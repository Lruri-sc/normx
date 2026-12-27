package controller

import (
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
)

func closedPort(t *testing.T) int {
	t.Helper()
	l, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		t.Fatalf("listen: %v", err)
	}
	defer l.Close()
	return l.Addr().(*net.TCPAddr).Port
}

// A server that is down could not even be renamed: saving always asked it first.
func TestNodeControllerUpdateAsksTheNodeOnlyWhenTheWayToItChanges(t *testing.T) {
	stored := func(t *testing.T) (*httptest.Server, *model.Node) {
		t.Helper()
		engine := newNodeCredentialTestEngine(t)
		node := &model.Node{
			Name:                "tokyo",
			Scheme:              "http",
			Address:             "127.0.0.1",
			Port:                closedPort(t),
			BasePath:            "/",
			ApiToken:            "stored-secret-token",
			Enable:              true,
			AllowPrivateAddress: true,
			TlsVerifyMode:       "skip",
			InboundSyncMode:     "all",
		}
		if err := database.GetDB().Create(node).Error; err != nil {
			t.Fatalf("seed node: %v", err)
		}
		server := httptest.NewServer(engine)
		t.Cleanup(server.Close)
		return server, node
	}
	for _, tc := range []struct {
		name  string
		edit  map[string]any
		saved bool
	}{
		{"a new name", map[string]any{"name": "osaka"}, true},
		{"a new port", map[string]any{"name": "osaka", "port": closedPort(t)}, false},
		{"a new token", map[string]any{"name": "osaka", "apiToken": "another-token"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			server, node := stored(t)
			payload := map[string]any{
				"name": node.Name, "scheme": "http", "address": node.Address, "port": node.Port,
				"basePath": "/", "enable": true, "allowPrivateAddress": true, "tlsVerifyMode": "skip",
			}
			for key, value := range tc.edit {
				payload[key] = value
			}
			raw, _ := json.Marshal(payload)
			res, err := http.Post(server.URL+"/panel/api/nodes/update/"+strconv.Itoa(node.Id), "application/json", strings.NewReader(string(raw)))
			if err != nil {
				t.Fatalf("update: %v", err)
			}
			defer res.Body.Close()
			var answer struct {
				Success bool   `json:"success"`
				Msg     string `json:"msg"`
			}
			if err := json.NewDecoder(res.Body).Decode(&answer); err != nil {
				t.Fatalf("decode answer: %v", err)
			}
			if answer.Success != tc.saved {
				t.Fatalf("success = %v (%s), want %v", answer.Success, answer.Msg, tc.saved)
			}
			var now model.Node
			if err := database.GetDB().First(&now, node.Id).Error; err != nil {
				t.Fatalf("load node: %v", err)
			}
			want := "tokyo"
			if tc.saved {
				want = "osaka"
			}
			if now.Name != want || now.Port != node.Port || now.ApiToken != "stored-secret-token" {
				t.Fatalf("stored = %q :%d, want %q :%d with its token kept", now.Name, now.Port, want, node.Port)
			}
		})
	}
}
