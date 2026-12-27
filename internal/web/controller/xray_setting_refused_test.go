package controller

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"net/url"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/dbtest"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/testxray"
	"github.com/mhsanaei/3x-ui/v3/internal/web/entity"
	"github.com/mhsanaei/3x-ui/v3/internal/web/locale"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

// A refused template left in the database would be loaded by the next start, which would then
// come up without a core.
func TestUpdateXraySettingKeepsTheWorkingTemplateWhenTheCoreRefuses(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("the fake core is a shell script")
	}
	gin.SetMode(gin.TestMode)
	tmp := t.TempDir()
	t.Setenv("XUI_DB_FOLDER", tmp)
	t.Setenv("XUI_BIN_FOLDER", tmp)
	t.Setenv("XRAY_LOCATION_ASSET", tmp)
	t.Setenv("xray.location.asset", tmp)
	dbtest.InitDB(t, filepath.Join(tmp, "x-ui.db"))

	engine := gin.New()
	engine.Use(func(c *gin.Context) {
		c.Set("I18n", func(_ locale.I18nType, key string, _ ...string) string { return key })
		c.Next()
	})
	a := NewXraySettingController(engine.Group("/panel/api"))
	t.Cleanup(func() {
		_ = a.XrayService.StopXray()
		_ = a.XrayService.IsNeedRestartAndSetFalse()
	})
	install := func(accepts bool) {
		t.Helper()
		next := filepath.Join(tmp, "next-core")
		if err := os.WriteFile(next, []byte(testxray.CoreScript("26.10.21", accepts)), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.Rename(next, xray.GetBinaryPath()); err != nil {
			t.Fatal(err)
		}
	}
	install(true)
	const testURL = "https://example.com/before"
	for key, value := range map[string]string{"xrayTemplateConfig": baseTemplate, "xrayOutboundTestUrl": testURL} {
		if err := database.GetDB().Create(&model.Setting{Key: key, Value: value}).Error; err != nil {
			t.Fatal(err)
		}
	}
	if err := a.XrayService.RestartXray(true); err != nil || !a.XrayService.IsXrayRunning() {
		t.Fatalf("seed running fake core: running=%v err=%v", a.XrayService.IsXrayRunning(), err)
	}

	install(false)
	form := url.Values{
		"xraySetting":     {strings.Replace(baseTemplate, `"warning"`, `"debug"`, 1)},
		"outboundTestUrl": {"https://example.com/after"},
	}
	req := httptest.NewRequest(http.MethodPost, "/panel/api/xray/update", strings.NewReader(form.Encode()))
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	rec := httptest.NewRecorder()
	engine.ServeHTTP(rec, req)
	var answer entity.Msg
	if err := json.Unmarshal(rec.Body.Bytes(), &answer); err != nil {
		t.Fatal(err)
	}
	if answer.Success || !strings.HasPrefix(answer.Reason, "config refused") ||
		answer.Msg != "pages.settings.toasts.modifySettings ("+answer.Reason+")" {
		t.Fatalf("a refused template was reported as %s", rec.Body.String())
	}

	for key, want := range map[string]string{"xrayTemplateConfig": baseTemplate, "xrayOutboundTestUrl": testURL} {
		var kept model.Setting
		if err := database.GetDB().Where("key = ?", key).First(&kept).Error; err != nil {
			t.Fatal(err)
		}
		if kept.Value != want {
			t.Errorf("%s after a refusal = %s, want %s", key, kept.Value, want)
		}
	}
	if !a.XrayService.IsXrayRunning() {
		t.Error("the working core did not survive the refusal")
	}
	if reason := a.XrayService.GetHeldBackConfig(); reason != "" {
		t.Errorf("the core runs what is saved, yet reports %q", reason)
	}
}
