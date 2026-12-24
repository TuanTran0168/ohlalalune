package livekit

import (
	"net/http"
	"os"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

func TestAccessIsLimitedToOneTableAndToTheMicrophone(t *testing.T) {
	server := Server{APIKey: "key", APISecret: "secret"}
	now := time.Now()
	access, err := server.IssueAccess("t1", guest.Guest{ID: "g1", DisplayName: "Trăng"}, now)
	if err != nil {
		t.Fatal(err)
	}
	var claims accessClaims
	if _, err := jwt.ParseWithClaims(access.Token, &claims, func(*jwt.Token) (any, error) { return []byte("secret"), nil }); err != nil {
		t.Fatal(err)
	}
	grant := claims.Video
	if claims.Subject != "g1" || grant.Room != "table-t1" || grant.RoomAdmin || grant.RoomList || *grant.CanPublishData || strings.Join(grant.CanPublishSources, ",") != "microphone" {
		t.Errorf("%+v", claims)
	}
	if claims.ExpiresAt.Sub(now) > accessLifetime+time.Second {
		t.Errorf("the token lives until %v", claims.ExpiresAt)
	}
}

// Needs a server: TEST_LIVEKIT_URL=http://localhost:42880
func TestTheRealServerAcceptsOurCalls(t *testing.T) {
	address := os.Getenv("TEST_LIVEKIT_URL")
	if address == "" {
		t.Skip("TEST_LIVEKIT_URL is not set")
	}
	server := Server{APIURL: address, APIKey: "ohlalalune-local", APISecret: "local-development-secret-of-32-characters", Client: http.DefaultClient}
	if _, err := server.ListRooms(t.Context()); err != nil {
		t.Error(err)
	}
	if err := server.Remove(t.Context(), "nowhere", "nobody"); err != nil {
		t.Errorf("removing somebody who already left: %v", err)
	}
	server.APISecret = "wrong"
	if _, err := server.ListRooms(t.Context()); err == nil {
		t.Error("a wrong secret must be refused")
	}
}
