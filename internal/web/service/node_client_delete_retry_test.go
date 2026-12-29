package service

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/google/uuid"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
)

// A client saved while the node is asked again for a deletion is left to that sync. The
// sync ended where the node refused, so the client waited until the deletion went through.
func TestClientSavedWhileADeletionIsRetriedReachesTheNode(t *testing.T) {
	setupClientNodeOrderDB(t)
	mgr := useTestRuntimeManager(t)
	const tag, port, deleted, saved = "in-46201", 46201, "deleted@example.test", "saved@example.test"
	asked, refused := make(chan struct{}), make(chan struct{})
	ask := sync.OnceFunc(func() { close(asked) })
	refuse := sync.OnceFunc(func() { close(refused) })
	var reached atomic.Bool
	peer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		var obj any
		switch r.URL.Path {
		case "/panel/api/inbounds/catalog", "/panel/api/inbounds/list":
			obj = []runtime.RemoteInboundOption{{Id: 1, Tag: tag, Port: port, Protocol: model.VLESS}}
		case "/panel/api/clients/del/" + deleted:
			ask()
			<-refused
			http.Error(w, "fixture: deletion unavailable", http.StatusServiceUnavailable)
			return
		case "/panel/api/inbounds/update/1", "/panel/api/clients/add":
			sent := r.FormValue("settings")
			if body, err := io.ReadAll(r.Body); err == nil {
				sent += string(body)
			}
			if strings.Contains(sent, saved) {
				reached.Store(true)
			}
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"success": true, "obj": obj})
	}))
	t.Cleanup(peer.Close)
	t.Cleanup(refuse)

	db := database.GetDB()
	node := reconcileTestNode(t, peer, "refuses-a-deletion", "all", nil)
	inbound := nodeInbound(t, node.Id, port, nil)
	queued := model.NodePendingClientDelete{NodeId: node.Id, Email: deleted, Generation: "queued", QueuedAt: time.Now().UnixMilli()}
	if err := errors.Join(db.Create(&queued).Error, (&NodeService{}).MarkNodeDirty(node.Id)); err != nil {
		t.Fatal(err)
	}
	inbounds, fence := &InboundService{}, &NodeConfigFence{}
	reconcile := func() error {
		var sampled model.Node
		if err := db.Take(&sampled, node.Id).Error; err != nil {
			return err
		}
		_, _, err := inbounds.ReconcileScheduledNode(t.Context(), mgr, &sampled, fence)
		return err
	}
	retried := make(chan error, 1)
	go func() { retried <- reconcile() }()
	select {
	case <-asked:
	case err := <-retried:
		t.Fatalf("the sync ended before it asked for the deletion: %v", err)
	}
	if _, err := (&ClientService{}).AddInboundClient(inbounds, &model.Inbound{
		Id: inbound.Id, Protocol: inbound.Protocol, Settings: clientsSettings(t, []model.Client{{Email: saved, ID: uuid.NewString(), Enable: true}}),
	}); err != nil {
		t.Fatal(err)
	}
	refuse()
	if err := <-retried; err == nil || !strings.Contains(err.Error(), "HTTP 503") {
		t.Fatalf("the refused deletion was reported as %v", err)
	}

	// The next round comes before the deletion is due again.
	if err := reconcile(); !OnlyNodeClientDeleteCoolingDown(err) {
		t.Fatalf("next sync: %v, want only the deletion left to deliver", err)
	}
	if !reached.Load() {
		t.Fatal("the client saved during the retry did not reach the node")
	}
}
