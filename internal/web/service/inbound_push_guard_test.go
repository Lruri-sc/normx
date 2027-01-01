package service

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"runtime"
	"strings"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/testxray"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

// serveInbounds stores rows and lets the running core have those that serve.
func serveInbounds(t *testing.T, rows map[*model.Inbound]bool) {
	t.Helper()
	dir := t.TempDir()
	t.Setenv("XUI_BIN_FOLDER", dir)
	if err := os.WriteFile(xray.GetBinaryPath(), []byte(testxray.CoreScript("26.10.21", true)), 0o755); err != nil {
		t.Fatal(err)
	}
	core := xray.NewTestProcess(&xray.Config{}, filepath.Join(dir, "core.json"))
	if err := core.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = core.Stop() })
	t.Cleanup(SetXrayProcessForTest(core))
	for row, serves := range rows {
		row.UserId = 1
		if row.Protocol == "" {
			row.Protocol, row.Settings, row.StreamSettings = model.VLESS, `{"clients":[],"decryption":"none"}`, `{"network":"tcp","security":"none"}`
		}
		if err := database.GetDB().Create(row).Error; err != nil {
			t.Fatal(err)
		}
		if serves {
			core.PutInbound(row.GenXrayInboundConfig())
		}
	}
}

func refusesFallback(err error) bool {
	return err != nil && strings.Contains(err.Error(), "may not set fallback dest")
}

func TestPushedFallbackLeadsToAnInboundThatServes(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("uses a shell stub for the managed process")
	}
	setupConflictDB(t)
	useTestRuntimeManager(t).SetLocalRuntimeOverride(&fakeNodeRuntime{})
	serveInbounds(t, map[*model.Inbound]bool{
		{Tag: "site", Enable: true, Port: 44400}:                                  true,
		{Tag: "loopback", Enable: true, Port: 44408, Listen: "127.0.0.1"}:         true,
		{Tag: "other-loopback", Enable: true, Port: 44409, Listen: "127.0.0.2"}:   true,
		{Tag: "one-address", Enable: true, Port: 44401, Listen: "10.0.0.7"}:       true,
		{Tag: "socket", Enable: true, Port: 44402, Listen: "/run/site.sock,0666"}: true,
		{Tag: "abstract", Enable: true, Port: 44411, Listen: "@@site"}:            true,
		// The core binds these two elsewhere than at /run/docker.sock.
		{Tag: "links", Enable: true, Port: 44412, Listen: "/run/shm/../docker.sock"}:                                                                  true,
		{Tag: "commas", Enable: true, Port: 44413, Listen: "/run/docker.sock,a,b"}:                                                                    true,
		{Tag: "datagrams", Enable: true, Port: 44403, Protocol: model.Hysteria, Settings: `{"clients":[]}`, StreamSettings: `{"network":"hysteria"}`}: true,
		{Tag: "off", Port: 44404}:                                 false,
		{Tag: "not-started", Enable: true, Port: 44405}:           false,
		{Tag: "off-socket", Port: 44406, Listen: "/run/off.sock"}: false,
		{Tag: "sidecar-relay", Enable: true, Port: 44407, Protocol: model.MTProto, Settings: `{"clients":[]}`}: true,
		{Tag: "core-api-port", Enable: true, Port: 62789}:                                                      true,
	})
	push := &InboundService{FromNodeSync: true}
	for dest, accepted := range map[string]bool{
		`44400`:             true,
		`"44400"`:           true,
		`"127.0.0.1:44400"`: true,
		`"localhost:44400"`: true,
		`"[::1]:44400"`:     true,
		`"10.0.0.7:44401"`:  true,
		`44408`:             true,
		`"localhost:44409"`: false,
		`"127.0.0.2:44409"`: true,
		`"/run/site.sock"`:  true,
		// The core dials the name as it is given, and the system follows links in it before "..".
		`"/run/lock/../site.sock"`: false,
		`"/run/site.sock,other"`:   false,
		`"/run/docker.sock"`:       false,
		`"@@site"`:                 true,
		`"@site"`:                  false,
		`"www.example.com:443"`:    true,
		`"10.0.0.5:44400"`:         false,
		`"0.0.0.0:44400"`:          true,
		`44401`:                    false,
		`"10.0.0.7:44400"`:         false,
		`"/run/other.sock"`:        false,
		`44403`:                    false,
		`44404`:                    false,
		`44405`:                    false,
		`"/run/off.sock"`:          false,
		`44407`:                    false,
		`62789`:                    false,
	} {
		_, _, err := push.AddInbound(&model.Inbound{
			Tag: "host", Enable: true, Port: 44410, Protocol: model.VLESS, StreamSettings: `{"network":"tcp","security":"none"}`,
			Settings: fmt.Sprintf(`{"clients":[],"decryption":"none","fallbacks":[{"dest":%s}]}`, dest),
		})
		if refusesFallback(err) == accepted || accepted && err != nil {
			t.Errorf("a fallback to %s: %v, want accepted=%t", dest, err, accepted)
		}
		if err := database.GetDB().Where("tag = ?", "host").Delete(&model.Inbound{}).Error; err != nil {
			t.Fatal(err)
		}
	}
}

// A node passes a push on to a node of its own, whose ports are not the ones of this host.
func TestPushedFallbackLeadsToTheServerOfTheInbound(t *testing.T) {
	setupConflictDB(t)
	mgr := useTestRuntimeManager(t)
	mgr.SetLocalRuntimeOverride(&fakeNodeRuntime{})
	db := database.GetDB()
	below := &model.Node{Name: "below", Address: "192.0.2.1", Port: 2053, Enable: true, Status: "online", Guid: "below-guid"}
	if err := db.Create(below).Error; err != nil {
		t.Fatal(err)
	}
	mgr.SetRuntimeOverride(below.Id, &fakeNodeRuntime{})
	row := func(tag string, port int, nodeID *int, origin string) *model.Inbound {
		ib := &model.Inbound{
			UserId: 1, Tag: tag, Enable: true, Port: port, Protocol: model.VLESS, NodeID: nodeID, OriginNodeGuid: origin,
			Settings: `{"clients":[],"decryption":"none"}`, StreamSettings: `{"network":"tcp","security":"none"}`,
		}
		if err := db.Create(ib).Error; err != nil {
			t.Fatal(err)
		}
		return ib
	}
	host := row("host", 44420, &below.Id, "below-guid")
	row("site", 44421, &below.Id, "below-guid")
	row("further-down", 44422, &below.Id, "third-guid")
	row("here", 44423, nil, "")
	if err := db.Model(row("off", 44424, &below.Id, "below-guid")).Update("enable", false).Error; err != nil {
		t.Fatal(err)
	}
	for port, accepted := range map[int]bool{44421: true, 44422: false, 44423: false, 44424: false} {
		pushed := *host
		pushed.NodeID = nil
		pushed.Settings = fmt.Sprintf(`{"clients":[],"decryption":"none","fallbacks":[{"dest":"127.0.0.1:%d"}]}`, port)
		_, _, err := (&InboundService{FromNodeSync: true}).UpdateInbound(&pushed)
		if refusesFallback(err) == accepted || accepted && err != nil {
			t.Errorf("a fallback to port %d: %v, want accepted=%t", port, err, accepted)
		}
	}
}

// The core's JSON reader folds more than ASCII case when it matches a key.
func TestPushedFieldsAreReadAsTheCoreReadsThem(t *testing.T) {
	setupConflictDB(t)
	useTestRuntimeManager(t).SetLocalRuntimeOverride(&fakeNodeRuntime{})
	for _, key := range []string{"realitySettings", "REALITYSETTINGS", "reality\u017fettings"} {
		stream := fmt.Sprintf(`{"network":"tcp","security":"reality",%q:{"target":"10.0.0.5:443"}}`, key)
		var read struct {
			RealitySettings struct{ Target string }
		}
		if err := json.Unmarshal([]byte(stream), &read); err != nil || read.RealitySettings.Target == "" {
			t.Fatalf("%q does not name the field: %v", key, err)
		}
		_, _, err := (&InboundService{FromNodeSync: true}).AddInbound(&model.Inbound{
			Enable: true, Port: 44430, Protocol: model.VLESS, Settings: `{"clients":[],"decryption":"none"}`, StreamSettings: stream,
		})
		if err == nil || !strings.Contains(err.Error(), "may not set REALITY target") {
			t.Errorf("%q: %v, want it refused", key, err)
		}
	}
}
