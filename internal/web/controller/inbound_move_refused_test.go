package controller

import (
	"bytes"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	goruntime "runtime"
	"strconv"
	"strings"
	"testing"

	"github.com/gin-gonic/gin"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/inboundmove"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/testxray"
	"github.com/mhsanaei/3x-ui/v3/internal/util/crypto"
	"github.com/mhsanaei/3x-ui/v3/internal/web/locale"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
	"github.com/mhsanaei/3x-ui/v3/internal/web/service"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

func runStubXray(t *testing.T) {
	t.Helper()
	if goruntime.GOOS == "windows" {
		t.Skip("the stub xray binary is a shell script")
	}
	binDir := t.TempDir()
	t.Setenv("XUI_BIN_FOLDER", binDir)
	t.Setenv("XUI_LOG_FOLDER", t.TempDir())
	if err := os.WriteFile(filepath.Join(binDir, xray.GetBinaryName()), []byte(testxray.CoreScript("0.0.0", true)), 0o755); err != nil {
		t.Fatal(err)
	}
	process := xray.NewProcess(&xray.Config{})
	if err := process.Start(); err != nil {
		t.Fatal(err)
	}
	restore := service.SetXrayProcessForTest(process)
	t.Cleanup(func() {
		_ = process.Stop()
		restore()
	})
}

// One panel plays both sides here: its own router answers as the node over pinned HTTPS.
func TestRefusedInboundMoveSaysWhatTheNodeNeeds(t *testing.T) {
	engine, api := newAPIAuthTestEngine(t)
	engine.Use(func(c *gin.Context) {
		c.Set("I18n", func(_ locale.I18nType, key string, _ ...string) string { return key })
	})
	api.registerInboundMovePeerRoutes(engine.Group(""))
	(&InboundController{}).registerMoveRoutes(engine.Group("/panel/api/inbounds", api.checkAPIAuth))
	previous := runtime.GetManager()
	runtime.SetManager(runtime.NewManager(runtime.LocalDeps{APIPort: func() int { return 0 }, SetNeedRestart: func() {}}))
	t.Cleanup(func() { runtime.SetManager(previous) })
	runStubXray(t)

	db := database.GetDB()
	owner, err := api.userService.GetFirstUser()
	if err != nil {
		t.Fatal(err)
	}
	guid, err := api.settingService.GetPanelGuid()
	if err != nil {
		t.Fatal(err)
	}
	for _, scope := range []string{model.ApiScopeAdmin, model.ApiScopeMonitor, model.ApiScopeNodeSync, model.ApiScopeNodeAdmin} {
		if err := db.Create(&model.ApiToken{Name: scope, Token: crypto.HashTokenSHA256("move-" + scope), Enabled: true, Scope: scope}).Error; err != nil {
			t.Fatal(err)
		}
	}
	entry := model.Inbound{
		UserId: owner.Id, Remark: "moving", Tag: "in-24470-tcp", Listen: "127.0.0.1", Port: 24470, Protocol: model.VLESS,
		Settings: `{"clients":[],"decryption":"none"}`, StreamSettings: `{"network":"tcp"}`, Sniffing: "{}",
	}
	if err := db.Create(&entry).Error; err != nil {
		t.Fatal(err)
	}

	served := httptest.NewTLSServer(engine)
	t.Cleanup(served.Close)
	outdated := httptest.NewTLSServer(http.NotFoundHandler())
	t.Cleanup(outdated.Close)
	pinned := func(srv *httptest.Server, name, scope string) model.Node {
		address, digest := srv.Listener.Addr().(*net.TCPAddr), sha256.Sum256(srv.Certificate().Raw)
		return model.Node{
			Name: name, Scheme: "https", Address: address.IP.String(), Port: address.Port, BasePath: "/", Guid: guid, Enable: true,
			ApiToken: "move-" + scope, AllowPrivateAddress: true, TlsVerifyMode: "pin", PinnedCertSha256: hex.EncodeToString(digest[:]),
		}
	}
	plain := pinned(served, "plain", model.ApiScopeNodeAdmin)
	plain.Scheme = "http"
	unchecked := pinned(served, "unchecked", model.ApiScopeNodeAdmin)
	unchecked.TlsVerifyMode = "skip"

	type answer struct {
		Success bool                      `json:"success"`
		Msg     string                    `json:"msg"`
		Reason  string                    `json:"reason"`
		Obj     *service.InboundMoveBlock `json:"obj"`
	}
	ask := func(path string, body any) (int, answer) {
		t.Helper()
		encoded, err := json.Marshal(body)
		if err != nil {
			t.Fatal(err)
		}
		r := httptest.NewRequest(http.MethodPost, "/panel/api/inbounds/move/"+path, bytes.NewReader(encoded))
		r.Header.Set("Authorization", "Bearer move-"+model.ApiScopeAdmin)
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		engine.ServeHTTP(w, r)
		var got answer
		if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
			t.Fatalf("%s: %v in %s", path, err, w.Body.String())
		}
		return w.Code, got
	}
	for _, tc := range []struct {
		node          model.Node
		preview       string
		previewReason string
		enroll        string
		enrollReason  string
	}{
		{plain, service.MoveNeedsHTTPS, runtime.ErrInboundMovePeerTLS.Error(), service.MoveNeedsHTTPS, runtime.ErrInboundMovePeerTLS.Error()},
		{unchecked, service.MoveNeedsHTTPS, runtime.ErrInboundMovePeerTLS.Error(), service.MoveNeedsHTTPS, runtime.ErrInboundMovePeerTLS.Error()},
		{pinned(outdated, "outdated", model.ApiScopeNodeAdmin), service.MoveNeedsUpdate, runtime.ErrInboundMovePeerUnsupported.Error(), service.MoveNeedsUpdate, runtime.ErrInboundMovePeerUnsupported.Error()},
		{pinned(served, "watching", model.ApiScopeMonitor), service.MoveNeedsToken, runtime.ErrInboundMovePeerScope.Error(), service.MoveNeedsToken, runtime.ErrInboundMovePeerScope.Error()},
		{pinned(served, "syncing", model.ApiScopeNodeSync), service.MoveNeedsEnroll, runtime.ErrInboundMovePeerEnrollment.Error(), service.MoveNeedsToken, runtime.ErrInboundMovePeerScope.Error()},
	} {
		t.Run(tc.node.Name, func(t *testing.T) {
			node := tc.node
			if err := db.Create(&node).Error; err != nil {
				t.Fatal(err)
			}
			for _, step := range []struct{ path, needs, reason string }{
				{strconv.Itoa(entry.Id) + "/preview", tc.preview, tc.previewReason},
				{"enroll/" + strconv.Itoa(node.Id), tc.enroll, tc.enrollReason},
			} {
				code, got := ask(step.path, InboundMoveInput{DestinationID: &node.Id})
				want := service.InboundMoveBlock{NodeID: node.Id, Needs: step.needs}
				if code != http.StatusConflict || got.Success || got.Obj == nil || *got.Obj != want || got.Reason != step.reason {
					t.Fatalf("%s: HTTP %d %+v (obj %+v), want %+v because %q", step.path, code, got, got.Obj, want, step.reason)
				}
			}
		})
	}
	t.Run("once it is enrolled only the move itself is judged", func(t *testing.T) {
		node := pinned(served, "ready", model.ApiScopeNodeAdmin)
		if err := db.Create(&node).Error; err != nil {
			t.Fatal(err)
		}
		if code, got := ask("enroll/"+strconv.Itoa(node.Id), nil); code != http.StatusOK || !got.Success {
			t.Fatalf("enroll: HTTP %d %+v", code, got)
		}
		// The destination is this same panel, so the entry is already there under its own tag.
		code, got := ask(strconv.Itoa(entry.Id)+"/preview", InboundMoveInput{DestinationID: &node.Id})
		if code != http.StatusConflict || got.Obj != nil || got.Reason != runtime.ErrInboundMovePeerOccupied.Error() {
			t.Fatalf("preview: HTTP %d %+v (obj %+v), want only %q", code, got, got.Obj, runtime.ErrInboundMovePeerOccupied)
		}
		// What the panel already knows is on that node can be named without asking it.
		neighbour := model.Inbound{
			UserId: owner.Id, NodeID: &node.Id, Remark: "neighbour", Tag: "n1-in-24470-tcp", Enable: true, Port: 24470, Protocol: model.Trojan,
			Settings: `{"clients":[]}`, StreamSettings: `{"network":"tcp"}`, Sniffing: "{}",
		}
		if err := db.Create(&neighbour).Error; err != nil {
			t.Fatal(err)
		}
		_, got = ask(strconv.Itoa(entry.Id)+"/preview", InboundMoveInput{DestinationID: &node.Id})
		if want := "port 24470 (tcp) already used by inbound 'neighbour' (#" + strconv.Itoa(neighbour.Id) + ") on *"; got.Reason != want {
			t.Fatalf("preview reason = %q, want %q", got.Reason, want)
		}
	})
	t.Run("what keeps an inbound of a node from this panel is named", func(t *testing.T) {
		node := pinned(served, "elsewhere", model.ApiScopeNodeAdmin)
		if err := db.Create(&node).Error; err != nil {
			t.Fatal(err)
		}
		for _, tc := range []struct {
			port                int
			stream, msg, reason string
		}{
			{24472, `{"network":"tcp","security":"reality","realitySettings":{"target":"127.0.0.1:2053"}}`, "pages.inbounds.move.hostBound", `may not set REALITY target to "127.0.0.1:2053"`},
			{entry.Port, entry.StreamSettings, "pages.inbounds.move.conflict", "port 24470 (tcp) already used by inbound 'moving' (#" + strconv.Itoa(entry.Id) + ")"},
		} {
			there := entry
			there.Id, there.NodeID, there.Tag = 0, &node.Id, "n9-in-"+strconv.Itoa(tc.port)+"-tcp"
			there.Port, there.StreamSettings = tc.port, tc.stream
			if err := db.Create(&there).Error; err != nil {
				t.Fatal(err)
			}
			code, got := ask(strconv.Itoa(there.Id)+"/preview", InboundMoveInput{DestinationID: new(int)})
			if code != http.StatusConflict || got.Obj != nil || got.Msg != tc.msg || !strings.Contains(got.Reason, tc.reason) {
				t.Errorf("HTTP %d %+v (obj %+v), want %s because %q", code, got, got.Obj, tc.msg, tc.reason)
			}
		}
	})
	t.Run("a stopped core is named on either side", func(t *testing.T) {
		node := pinned(served, "stopped", model.ApiScopeNodeAdmin)
		if err := db.Create(&node).Error; err != nil {
			t.Fatal(err)
		}
		restore := service.SetXrayProcessForTest(nil)
		defer restore()
		_, got := ask(strconv.Itoa(entry.Id)+"/preview", InboundMoveInput{DestinationID: &node.Id})
		if want := (service.InboundMoveBlock{NodeID: 0, Needs: service.MoveNeedsCore}); got.Obj == nil || *got.Obj != want {
			t.Fatalf("this panel: %+v (obj %+v), want %+v", got, got.Obj, want)
		}
		stage, err := json.Marshal(service.MoveStagePayload{Inbound: model.Inbound{
			Tag: "arriving", Port: 24471, Protocol: model.VLESS, Settings: `{"clients":[]}`, StreamSettings: "{}", Sniffing: "{}",
		}})
		if err != nil {
			t.Fatal(err)
		}
		digest := sha256.Sum256(stage)
		peer := runtime.InboundMovePeerIdentity{Version: runtime.InboundMovePeerVersion, GUID: guid, Incarnation: inboundmove.CurrentIncarnation()}
		err = runtime.NewRemote(&node, nil).CheckInboundMovePeer(t.Context(), runtime.InboundMovePeerRequest{
			Peer: peer, CoordinatorGUID: guid, CoordinatorIncarnation: peer.Incarnation, InboundID: 1, Role: inboundmove.Destination,
			Resource: "tag:arriving", SnapshotDigest: hex.EncodeToString(digest[:]), KeepDisabled: true,
			Step: string(inboundmove.StageDestination), RequestDigest: hex.EncodeToString(digest[:]), Stage: stage,
		})
		if !errors.Is(err, runtime.ErrInboundMovePeerStopped) {
			t.Fatalf("the node: %v, want %v", err, runtime.ErrInboundMovePeerStopped)
		}
	})
}
