package sub

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"testing"
	"time"

	"github.com/gin-gonic/gin"

	"github.com/mhsanaei/3x-ui/v3/internal/database"
	"github.com/mhsanaei/3x-ui/v3/internal/xray"
)

// Apps get a made-up date for a term that has not started, as they know nothing else.
// On the page that date would move every day, so it has to be told the length instead.
func TestSubPageDataTellsATermThatHasNotStarted(t *testing.T) {
	gin.SetMode(gin.TestMode)
	const day = int64(24 * 60 * 60)
	month := -30 * day * 1000
	later := time.Now().Add(48 * time.Hour).UnixMilli()

	for _, tc := range []struct {
		name     string
		expiries []int64
		want     int64
	}{
		{"it starts with the first connection", []int64{month}, 30 * day},
		{"several people share the same one", []int64{month, month}, 30 * day},
		{"theirs differ", []int64{month, -7 * day * 1000}, 0},
		{"one of them has started", []int64{month, later}, 0},
		{"the first has started", []int64{later, month}, 0},
		{"it ends on a date", []int64{later}, 0},
		{"it never ends", []int64{0}, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			initSubDB(t)
			for i, expiry := range tc.expiries {
				email := fmt.Sprintf("p%d@x", i)
				seedInfoEndpointSub(t, "term-sub", email)
				if err := database.GetDB().Create(&xray.ClientTraffic{Email: email, Enable: true, ExpiryTime: expiry}).Error; err != nil {
					t.Fatalf("seed traffic: %v", err)
				}
			}
			router := gin.New()
			NewSUBController(router.Group("/"))
			w := httptest.NewRecorder()
			router.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "http://sub.example.com/sub/term-sub?format=info", nil))

			var info struct {
				FirstUseTerm *int64 `json:"firstUseTerm"`
			}
			if err := json.Unmarshal(w.Body.Bytes(), &info); err != nil {
				t.Fatalf("body is not valid JSON: %v; body=%s", err, w.Body.String())
			}
			if info.FirstUseTerm == nil || *info.FirstUseTerm != tc.want {
				t.Fatalf("firstUseTerm = %v, want %d; body=%s", info.FirstUseTerm, tc.want, w.Body.String())
			}
		})
	}
}
