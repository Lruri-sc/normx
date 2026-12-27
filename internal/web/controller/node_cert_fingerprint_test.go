package controller

import (
	"bytes"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net"
	"net/http"
	"net/http/httptest"
	"testing"
)

// Pinning was chosen but there is nothing to pin yet: that is exactly when the certificate is asked for.
func TestNodeCertificateIsFetchedBeforeItCanBePinned(t *testing.T) {
	engine := newNodeCredentialTestEngine(t)
	node := httptest.NewTLSServer(http.NotFoundHandler())
	t.Cleanup(node.Close)
	address, digest := node.Listener.Addr().(*net.TCPAddr), sha256.Sum256(node.Certificate().Raw)
	for _, tc := range []struct{ name, pin string }{
		{"no pin yet", ""},
		{"an unusable one", "not-a-pin"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			body, err := json.Marshal(map[string]any{
				"name": "osaka", "scheme": "https", "address": address.IP.String(), "port": address.Port, "basePath": "/",
				"enable": true, "allowPrivateAddress": true, "tlsVerifyMode": "pin", "pinnedCertSha256": tc.pin,
			})
			if err != nil {
				t.Fatal(err)
			}
			r := httptest.NewRequest(http.MethodPost, "/panel/api/nodes/certFingerprint", bytes.NewReader(body))
			r.Header.Set("Content-Type", "application/json")
			w := httptest.NewRecorder()
			engine.ServeHTTP(w, r)
			var got struct {
				Success bool   `json:"success"`
				Reason  string `json:"reason"`
				Obj     string `json:"obj"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &got); err != nil {
				t.Fatalf("HTTP %d: %v in %s", w.Code, err, w.Body.String())
			}
			if want := base64.StdEncoding.EncodeToString(digest[:]); !got.Success || got.Obj != want {
				t.Fatalf("fingerprint = %q because %q, want %q", got.Obj, got.Reason, want)
			}
		})
	}
}
