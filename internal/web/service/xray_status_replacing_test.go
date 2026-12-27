package service

import (
	"runtime"
	"testing"
	"time"

	"github.com/mhsanaei/3x-ui/v3/internal/testxray"
)

// The status is sampled every two seconds and shown until the next sample, so one taken
// between two cores told everyone for two seconds that nobody could connect.
func TestStatusStaysRunningWhileOneCoreReplacesAnother(t *testing.T) {
	if runtime.GOOS == "windows" {
		t.Skip("shell stand-in requires POSIX /bin/sh")
	}
	svc, _ := setupStageBReadinessFixture(t, testxray.CoreScript("26.10.21", true))
	// A settled IP cache keeps GetStatus from starting a background resolver.
	sampler := &ServerService{
		cachedIPv4: "192.0.2.1", cachedIPv6: "N/A",
		nextIPv4Lookup: time.Now().Add(time.Hour), nextIPv6Lookup: time.Now().Add(time.Hour),
	}
	state := func() ProcessState { return sampler.GetStatus(nil).Xray.State }

	var between ProcessState
	svc.beforePromoteLaunching = func() { between = state() }
	if err := svc.RestartXray(true); err != nil {
		t.Fatalf("first start: %v", err)
	}
	if between == Running {
		t.Fatal("a core that has never run was reported running before it was verified")
	}

	if err := svc.RestartXray(true); err != nil {
		t.Fatalf("replacement: %v", err)
	}
	if between != Running {
		t.Fatalf("status between two cores = %q, want %q", between, Running)
	}

	// A replacement that never comes up leaves nothing running, and the status has to say so.
	svc.beforePromoteLaunching = func() { xrayState.requestStop() }
	if err := svc.RestartXray(true); err == nil {
		t.Fatal("a stop requested during the replacement was ignored")
	}
	if got := state(); got == Running {
		t.Fatal("the replaced core is gone, yet the status still says it runs")
	}
}
