package testport

import (
	"fmt"
	"io"
	"net"
	"os"
	"os/exec"
	"runtime"
	"strconv"
	"testing"
)

// Any socket opened meanwhile, by any program, can be given a port the kernel offers.
func TestKernelNeverOffersAReservedPort(t *testing.T) {
	reserved := map[int]bool{}
	for range 8 {
		reserved[TCPAndUDP(t)] = true
	}
	for _, network := range []string{"tcp", "udp"} {
		for range 10000 {
			port, release, err := bind(network, ":0")
			if err != nil {
				t.Fatal(err)
			}
			release()
			if reserved[port] {
				t.Fatalf("the kernel offered %s port %d while a test still held it", network, port)
			}
		}
	}
}

// go test runs packages side by side, each in a process of its own.
func TestReserveSkipsAPortAnotherProcessReserved(t *testing.T) {
	const reserveOnly = "TESTPORT_RESERVE_ONLY"
	if os.Getenv(reserveOnly) != "" {
		fmt.Println(TCP(t))
		_, _ = io.Copy(io.Discard, os.Stdin)
		return
	}
	other := exec.Command(os.Args[0], "-test.run=^"+t.Name()+"$")
	other.Env = append(os.Environ(), reserveOnly+"=1")
	stdin, err := other.StdinPipe()
	if err != nil {
		t.Fatal(err)
	}
	stdout, err := other.StdoutPipe()
	if err != nil {
		t.Fatal(err)
	}
	if err := other.Start(); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		_ = stdin.Close()
		_ = other.Wait()
	})
	var taken int
	if _, err := fmt.Fscan(stdout, &taken); err != nil {
		t.Fatalf("the other process reserved no port: %v", err)
	}

	free := unreserved(t, 1)[0]
	offer(t, taken, free)
	if got := TCP(t); got != free {
		t.Fatalf("TCP() = %d, want %d: another process has reserved %d", got, free, taken)
	}
}

func TestReservedPortIsFreeOnceItsTestEnds(t *testing.T) {
	port := unreserved(t, 1)[0]
	for _, name := range []string{"first holder", "next holder"} {
		t.Run(name, func(t *testing.T) {
			offer(t, port)
			if got := TCP(t); got != port {
				t.Fatalf("TCP() = %d, want %d", got, port)
			}
		})
	}
}

// An inbound without a listen address binds every address, so a port held on any of them
// stops the core.
func TestReserveSkipsAPortHeldOnAnyAddress(t *testing.T) {
	hosts := []string{"", "127.0.0.1"}
	if runtime.GOOS == "linux" {
		hosts = append(hosts, "127.0.0.2") // only Linux answers there without configuration
	}
	for _, tc := range []struct {
		name     string
		reserve  func(testing.TB) int
		networks []string
	}{
		{"TCP", TCP, []string{"tcp"}},
		{"UDP", UDP, []string{"udp"}},
		{"TCPAndUDP", TCPAndUDP, []string{"tcp", "udp"}},
	} {
		for _, network := range tc.networks {
			for _, host := range hosts {
				t.Run(fmt.Sprintf("%s with %s held on %q", tc.name, network, host), func(t *testing.T) {
					ports := unreserved(t, 2)
					held, free := ports[0], ports[1]
					_, release, err := bind(network, net.JoinHostPort(host, strconv.Itoa(held)))
					if err != nil {
						t.Fatal(err)
					}
					t.Cleanup(release)
					offer(t, held, free)
					if got := tc.reserve(t); got != free {
						t.Fatalf("%s() = %d, want %d: %s port %d is held on %q", tc.name, got, free, network, held, host)
					}
				})
			}
		}
	}
}

// unreserved returns different ports that nothing held a moment ago.
func unreserved(t *testing.T, count int) []int {
	t.Helper()
	ports := make([]int, count)
	for i := range ports {
		port, release, err := claim([]string{"tcp", "udp"})
		if err != nil {
			t.Fatal(err)
		}
		defer release()
		ports[i] = port
	}
	return ports
}

// offer replaces the random draw with these ports, in turn.
func offer(t *testing.T, ports ...int) {
	t.Helper()
	random := draw
	t.Cleanup(func() { draw = random })
	draw = func() int {
		if len(ports) == 0 {
			t.Fatal("every port the test offered was refused")
		}
		port := ports[0]
		ports = ports[1:]
		return port
	}
}
