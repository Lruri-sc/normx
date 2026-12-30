// Package testport reserves ports for tests whose fixture binds them later. A port is
// probed on every address, since an inbound without a listen address binds them all.
package testport

import (
	"context"
	"fmt"
	"math/rand/v2"
	"net"
	"strconv"
	"strings"
	"testing"
)

var listenConfig net.ListenConfig

// TCP returns a TCP port that stays the caller's until its test ends.
func TCP(tb testing.TB) int {
	tb.Helper()
	return reserve(tb, "tcp")
}

// UDP returns a UDP port that stays the caller's until its test ends.
func UDP(tb testing.TB) int {
	tb.Helper()
	return reserve(tb, "udp")
}

// TCPAndUDP returns one port free for both protocols, for a listener pair on one number.
// A port free for TCP can be taken, or excluded on Windows, for UDP.
func TCPAndUDP(tb testing.TB) int {
	tb.Helper()
	return reserve(tb, "tcp", "udp")
}

func reserve(tb testing.TB, networks ...string) int {
	tb.Helper()
	port, release, err := claim(networks)
	if err != nil {
		tb.Fatal(err)
	}
	tb.Cleanup(release)
	return port
}

// draw picks an even port below those a kernel offers by itself, from 32768 on Linux and 49152
// on macOS and Windows: any socket opened before the fixture binds could be given one of those.
var draw = func() int { return 22000 + 2*rand.IntN(5000) }

// claim marks an even port as reserved by holding the odd one above it: packages are tested
// side by side, and a socket is what the other test processes can see.
func claim(networks []string) (port int, release func(), err error) {
	for range 1024 {
		port = draw()
		if _, release, err = bind("tcp", net.JoinHostPort("127.0.0.1", strconv.Itoa(port+1))); err != nil {
			continue
		}
		if err = probe(port, networks); err == nil {
			return port, release, nil
		}
		release()
	}
	return 0, nil, fmt.Errorf("no port free on every address for %s: %w", strings.Join(networks, " and "), err)
}

// probe binds the port on the wildcard address and on loopback: Linux refuses a wildcard
// bind over any held address, BSD only over a held wildcard one.
func probe(port int, networks []string) error {
	for _, network := range networks {
		for _, host := range []string{"", "127.0.0.1"} {
			_, release, err := bind(network, net.JoinHostPort(host, strconv.Itoa(port)))
			if err != nil {
				return err
			}
			release()
		}
	}
	return nil
}

func bind(network, address string) (port int, release func(), err error) {
	if network == "udp" {
		conn, err := listenConfig.ListenPacket(context.Background(), network, address)
		if err != nil {
			return 0, nil, err
		}
		return conn.LocalAddr().(*net.UDPAddr).Port, func() { _ = conn.Close() }, nil
	}
	listener, err := listenConfig.Listen(context.Background(), network, address)
	if err != nil {
		return 0, nil, err
	}
	return listener.Addr().(*net.TCPAddr).Port, func() { _ = listener.Close() }, nil
}
