package service

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"

	"google.golang.org/protobuf/proto"

	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/util/wirecodec"
	"github.com/mhsanaei/3x-ui/v3/internal/util/wirecodec/nodepb"
)

// The probe error is stored, shown and sent to chats; the base path in its URL hides the node's panel.
func TestProbeErrorKeepsTheBasePathOut(t *testing.T) {
	setupConflictDB(t)
	srv := httptest.NewServer(http.NotFoundHandler())
	u, err := url.Parse(srv.URL)
	if err != nil {
		t.Fatal(err)
	}
	srv.Close()
	port, err := strconv.Atoi(u.Port())
	if err != nil {
		t.Fatal(err)
	}
	node := &model.Node{Id: 1, Scheme: "http", Address: u.Hostname(), Port: port, BasePath: "/hidden-path/", ApiToken: "t", AllowPrivateAddress: true}
	patch, err := (&NodeService{}).Probe(context.Background(), node)
	if err == nil || strings.Contains(patch.LastError, "hidden-path") || !strings.Contains(patch.LastError, "connection refused") {
		t.Fatalf("probe error = %q, want the reason without the base path", patch.LastError)
	}
}

// What a node says is stored on its row, listed with every node and sent to chats: Telegram refuses a
// message over 4096 characters whole, and with it the alert.
func TestProbeCutsWhatTheNodeSays(t *testing.T) {
	setupConflictDB(t)
	long := strings.Repeat("é", 200_000)
	for _, tc := range []struct{ name, reply string }{
		{"refusal", fmt.Sprintf(`{"success":false,"msg":%q}`, long)},
		{"core error", fmt.Sprintf(`{"success":true,"obj":{"panelGuid":"g","xray":{"state":"error","errorMsg":%q}}}`, long)},
	} {
		for _, format := range []string{wirecodec.MediaTypeProtobuf, "application/json"} {
			t.Run(tc.name+" as "+format, func(t *testing.T) {
				srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
					body := []byte(tc.reply)
					if format == wirecodec.MediaTypeProtobuf {
						envelope := &nodepb.Envelope{Msg: long}
						if tc.name == "core error" {
							envelope = &nodepb.Envelope{Success: true, Obj: &nodepb.Envelope_ServerStatus{ServerStatus: &nodepb.ServerStatusResponse{
								Status: &nodepb.ServerStatus{PanelGuid: "g", XrayState: "error", XrayErrorMsg: long},
							}}}
						}
						var err error
						if body, err = proto.Marshal(envelope); err != nil {
							t.Error(err)
						}
					}
					w.Header().Set("Content-Type", format)
					_, _ = w.Write(body)
				}))
				t.Cleanup(srv.Close)
				patch, _ := (&NodeService{}).Probe(t.Context(), reconcileTestNode(t, srv, tc.name+format, "all", nil))
				said := patch.LastError + patch.XrayError
				if !strings.Contains(said, "éé") || !strings.HasSuffix(said, "(truncated)") || len(said) > 1100 {
					t.Fatalf("kept %d bytes ending in %q, want the start of it, marked as cut", len(said), said[max(0, len(said)-20):])
				}
			})
		}
	}
}
