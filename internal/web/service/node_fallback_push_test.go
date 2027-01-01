package service

import (
	"encoding/json"
	"errors"
	"fmt"
	"maps"
	"net/http"
	"net/http/httptest"
	"slices"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/database/model"
	"github.com/mhsanaei/3x-ui/v3/internal/util/wirecodec"
	"github.com/mhsanaei/3x-ui/v3/internal/web/runtime"
)

const fallbackHostStream = `{"network":"tcp","security":"tls","tlsSettings":{"certificates":[{"certificateFile":"/c","keyFile":"/k"}]}}`

// fallbackNode stores inbounds like a node. As a real one does, it refuses a fallback to a port of its own that
// nothing serves on, unless the inbound has that fallback already.
type fallbackNode struct {
	t        *testing.T
	mu       sync.Mutex
	rows     map[int]*model.Inbound
	requests []string
	// silent are ports nothing serves on though their inbound is on; refuse turns an inbound down for another reason.
	silent []int
	refuse func(*model.Inbound) bool

	node  *model.Node
	fence *NodeConfigFence
	svc   *InboundService
}

// newFallbackNode is an empty node and a panel that owes it "host" on 443 and then "site" on 445.
func newFallbackNode(t *testing.T, siteOn bool) *fallbackNode {
	t.Helper()
	setupConflictDB(t)
	startSerializedWriter(t)
	useTestRuntimeManager(t)
	n := &fallbackNode{t: t, rows: map[int]*model.Inbound{}, fence: &NodeConfigFence{}, svc: &InboundService{}}
	srv := httptest.NewServer(http.HandlerFunc(n.serve))
	t.Cleanup(srv.Close)
	n.node = reconcileTestNode(t, srv, "fallbacks", "all", nil)
	for _, ib := range []*model.Inbound{
		{Remark: "host", Port: 443, Enable: true, StreamSettings: fallbackHostStream},
		{Remark: "site", Port: 445, Enable: siteOn, StreamSettings: `{"network":"tcp"}`},
	} {
		ib.UserId, ib.NodeID, ib.Tag = 1, &n.node.Id, fmt.Sprintf("in-%d-tcp", ib.Port)
		ib.Protocol, ib.Settings = model.VLESS, `{"clients":[],"decryption":"none"}`
		if err := database.GetDB().Create(ib).Error; err != nil {
			t.Fatal(err)
		}
	}
	n.owe()
	return n
}

func dests(t *testing.T, ib *model.Inbound) []string {
	t.Helper()
	var settings struct{ Fallbacks []struct{ Dest any } }
	if err := json.Unmarshal([]byte(ib.Settings), &settings); err != nil {
		t.Errorf("settings of %s: %v", ib.Remark, err)
	}
	var out []string
	for _, rule := range settings.Fallbacks {
		out = append(out, fmt.Sprint(rule.Dest))
	}
	return out
}

func (n *fallbackNode) store(id int, r *http.Request) error {
	if err := r.ParseForm(); err != nil {
		return err
	}
	port, _ := strconv.Atoi(r.Form.Get("port"))
	total, _ := strconv.ParseInt(r.Form.Get("total"), 10, 64)
	next := &model.Inbound{
		Id: id, Tag: r.Form.Get("tag"), Remark: r.Form.Get("remark"), Listen: r.Form.Get("listen"), Port: port, Total: total,
		Protocol: model.Protocol(r.Form.Get("protocol")), Enable: r.Form.Get("enable") == "true", TrafficReset: r.Form.Get("trafficReset"),
		Settings: r.Form.Get("settings"), StreamSettings: r.Form.Get("streamSettings"), Sniffing: r.Form.Get("sniffing"),
	}
	if n.refuse != nil && n.refuse(next) {
		return wirecodec.InboundPortConflict
	}
	var has []string
	if old := n.rows[id]; old != nil {
		has = dests(n.t, old)
	}
	var refused wirecodec.RefusedFallbacks
	for _, dest := range dests(n.t, next) {
		to, here := strings.CutPrefix(dest, "127.0.0.1:")
		serves := slices.ContainsFunc(slices.Collect(maps.Values(n.rows)), func(ib *model.Inbound) bool {
			return ib.Enable && strconv.Itoa(ib.Port) == to && !slices.Contains(n.silent, ib.Port)
		})
		if here && !serves && !slices.Contains(has, dest) {
			refused = append(refused, dest)
		}
	}
	if len(refused) > 0 {
		return refused
	}
	n.rows[id] = next
	return nil
}

func (n *fallbackNode) serve(w http.ResponseWriter, r *http.Request) {
	n.mu.Lock()
	defer n.mu.Unlock()
	path := strings.TrimPrefix(r.URL.Path, "/panel/api/inbounds/")
	verb, rawID, _ := strings.Cut(path, "/")
	id, _ := strconv.Atoi(rawID)
	var obj any
	var err error
	switch verb {
	case "catalog":
		obj = n.listed()
	case "add":
		id = len(n.rows) + 1
		n.requests = append(n.requests, path)
		err = n.store(id, r)
		obj = n.rows[id]
	case "update":
		n.requests = append(n.requests, path)
		err = n.store(id, r)
		obj = n.rows[id]
	default:
		http.NotFound(w, r)
		return
	}
	answer := map[string]any{"success": err == nil, "obj": obj}
	if err != nil {
		answer["msg"] = err.Error()
		answer["obj"], _ = errors.AsType[wirecodec.RefusedFallbacks](err)
		answer["code"], _ = errors.AsType[wirecodec.InboundConfigRejection](err)
	}
	_ = json.NewEncoder(w).Encode(answer)
}

func (n *fallbackNode) listed() []*model.Inbound {
	rows := make([]*model.Inbound, 0, len(n.rows))
	for _, id := range slices.Sorted(maps.Keys(n.rows)) {
		row := *n.rows[id]
		rows = append(rows, &row)
	}
	return rows
}

func (n *fallbackNode) there(remark string) *model.Inbound {
	n.t.Helper()
	n.mu.Lock()
	defer n.mu.Unlock()
	rows := n.listed()
	i := slices.IndexFunc(rows, func(ib *model.Inbound) bool { return ib.Remark == remark })
	if i < 0 {
		n.t.Fatalf("the node has no %q", remark)
	}
	return rows[i]
}

func (n *fallbackNode) id(remark string) int {
	n.t.Helper()
	var row model.Inbound
	if err := database.GetDB().Select("id").Where("remark = ?", remark).Take(&row).Error; err != nil {
		n.t.Fatal(err)
	}
	return row.Id
}

func (n *fallbackNode) owe() {
	n.t.Helper()
	if err := (&NodeService{}).MarkNodeDirty(n.node.Id); err != nil {
		n.t.Fatal(err)
	}
}

func (n *fallbackNode) reload() *model.Node {
	n.t.Helper()
	row, err := (&NodeService{}).GetById(n.node.Id)
	if err != nil {
		n.t.Fatal(err)
	}
	return row
}

func (n *fallbackNode) fallBack(rules ...FallbackInput) {
	n.t.Helper()
	if err := (&FallbackService{}).SetByMaster(n.id("host"), rules); err != nil {
		n.t.Fatal(err)
	}
}

func (n *fallbackNode) switchOn(remark string, on bool) {
	n.t.Helper()
	if _, err := n.svc.SetInboundEnable(n.id(remark), on); err != nil {
		n.t.Fatal(err)
	}
}

// editThere is what the admin of the node does to an inbound.
func (n *fallbackNode) editThere(remark string, change func(*model.Inbound)) {
	n.t.Helper()
	edited := n.there(remark)
	change(edited)
	n.mu.Lock()
	n.rows[edited.Id] = edited
	n.mu.Unlock()
}

func (n *fallbackNode) setTotal(remark string, total int64) {
	n.t.Helper()
	if err := database.GetDB().Model(&model.Inbound{}).Where("remark = ?", remark).Update("total", total).Error; err != nil {
		n.t.Fatal(err)
	}
	n.owe()
}

// pass is what some ticks of the job do for the node: apply what is owed, then adopt what it reports. It returns
// how many times the panel pushed an inbound.
func (n *fallbackNode) pass() int {
	n.t.Helper()
	n.mu.Lock()
	n.requests = nil
	n.mu.Unlock()
	if row := n.reload(); row.ConfigDirty {
		_, _, err := n.svc.ReconcileScheduledNode(n.t.Context(), runtime.GetManager(), row, n.fence)
		n.t.Logf("reconcile: %v", err)
	}
	// The first report after an apply has no say yet.
	for range 2 {
		row := n.reload()
		authority, err := n.fence.Capture(n.t.Context(), row)
		if err != nil {
			n.t.Fatal(err)
		}
		move, err := ReadNodeMovePollStamp(n.t.Context(), row.Id)
		if err != nil {
			n.t.Fatal(err)
		}
		n.mu.Lock()
		snap := &runtime.TrafficSnapshot{Inbounds: n.listed()}
		n.mu.Unlock()
		if _, err := n.svc.MergeScheduledNodeTraffic(n.t.Context(), row, snap, n.svc.BeginNodeOnlinePoll(row.Id), time.Now(), move, authority, true, nil); err != nil {
			n.t.Fatalf("merge: %v", err)
		}
	}
	n.mu.Lock()
	defer n.mu.Unlock()
	return len(n.requests)
}

// later is a pass after every delay has run out.
func (n *fallbackNode) later() int {
	runtime.GetManager().InvalidateNode(n.node.Id)
	return n.pass()
}

func (n *fallbackNode) expect(when string, owed bool, want ...string) {
	n.t.Helper()
	if got := dests(n.t, n.there("host")); !slices.Equal(got, want) {
		n.t.Errorf("%s: the host falls back to %q, want %q", when, got, want)
	}
	if got := n.reload().ConfigDirty; got != owed {
		n.t.Errorf("%s: the node still waits for its config: %t, want %t", when, got, owed)
	}
}

// A rule to an inbound that is off leads nowhere, so its host gets it once that is on. Off again it stays: to take
// a rule away sets the host up anew and drops everyone on it.
func TestHostGetsItsFallbackOnceTheInboundIsOn(t *testing.T) {
	n := newFallbackNode(t, false)
	n.fallBack(FallbackInput{ChildId: n.id("site")})
	n.pass()
	n.expect("while it is off", false)
	n.editThere("host", func(ib *model.Inbound) { ib.Total = 777 })
	n.pass()
	n.expect("edited there without the rule", false)
	n.switchOn("site", true)
	n.pass()
	n.expect("once it is on", false, "127.0.0.1:445")
	n.switchOn("site", false)
	n.setTotal("host", 12345)
	n.pass()
	n.expect("off again", false, "127.0.0.1:445")
	if got := n.there("host").Total; got != 12345 {
		t.Errorf("the host has a total of %d on the node, want 12345", got)
	}
}

// The admin of the node can switch that inbound on as well.
func TestHostGetsItsFallbackWhenTheNodeSwitchesTheInboundOn(t *testing.T) {
	n := newFallbackNode(t, false)
	n.fallBack(FallbackInput{ChildId: n.id("site")})
	n.pass()
	n.editThere("site", func(ib *model.Inbound) { ib.Enable = true })
	n.pass()
	n.later()
	n.expect("switched on there", false, "127.0.0.1:445")
	if !n.there("site").Enable {
		t.Error("the panel switched it off again")
	}
}

// Only the node knows that nothing serves on the port: its core is down, or another program has it. The rest of
// the host arrives all the same, and the rule is tried again after its delay.
func TestARefusedFallbackHoldsBackNothingElse(t *testing.T) {
	n := newFallbackNode(t, true)
	n.silent = []int{445}
	n.fallBack(FallbackInput{ChildId: n.id("site")}, FallbackInput{Dest: "www.example.com:443", Path: "/away"})
	n.pass()
	n.expect("refused", true, "www.example.com:443")
	n.setTotal("host", 12345)
	n.pass()
	if got := n.there("host").Total; got != 12345 {
		t.Errorf("the host has a total of %d on the node, want 12345", got)
	}
	if got := n.pass(); got != 0 {
		t.Errorf("pushed %d times before the delay has passed", got)
	}
	n.silent = nil
	n.later()
	n.expect("once something serves there", false, "127.0.0.1:445", "www.example.com:443")
}

// The host is the older inbound; what it falls back to has to be there first.
func TestAnEmptyNodeGetsTheHostLast(t *testing.T) {
	n := newFallbackNode(t, true)
	n.fallBack(FallbackInput{ChildId: n.id("site")})
	if got := n.pass(); got != 2 {
		t.Errorf("pushed %d times to set up two inbounds", got)
	}
	n.expect("set up anew", false, "127.0.0.1:445")
}

// Turned down for a reason of its own, a host waits like any inbound, both with its rule and without.
func TestARefusedHostIsNotPushedEveryPass(t *testing.T) {
	n := newFallbackNode(t, true)
	n.silent = []int{445}
	n.refuse = func(ib *model.Inbound) bool { return ib.Remark == "host" && len(dests(t, ib)) == 0 }
	n.fallBack(FallbackInput{ChildId: n.id("site")})
	pushed := 0
	for range 4 {
		pushed += n.pass()
	}
	if pushed != 3 {
		t.Errorf("pushed %d times in four passes, want the site once and the host once with and once without its rule", pushed)
	}
}

// The rules of a host are rows of their own: to save them changes no inbound, and the node has to get them still.
func TestSavedFallbacksReachTheNode(t *testing.T) {
	n := newFallbackNode(t, true)
	n.pass()
	n.expect("without a rule", false)
	n.fallBack(FallbackInput{ChildId: n.id("site")})
	n.pass()
	n.expect("with a rule", false, "127.0.0.1:445")
}
