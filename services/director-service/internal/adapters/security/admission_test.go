package security

import (
	"crypto/ed25519"
	"crypto/rand"
	"crypto/x509"
	"encoding/pem"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

func TestSignedAdmissionCanBeVerifiedWithThePublicKey(t *testing.T) {
	publicKey, privateKey, _ := ed25519.GenerateKey(rand.Reader)
	encoded, _ := x509.MarshalPKCS8PrivateKey(privateKey)
	signer, err := NewAdmissionSigner("key-1", string(pem.EncodeToMemory(&pem.Block{Type: "PRIVATE KEY", Bytes: encoded})))
	if err != nil {
		t.Fatal(err)
	}
	now := time.Now()
	token, err := signer.Sign(application.Admission{ShowID: "show", GuestID: "guest", DisplayName: "Trăng", AreaID: "area-1", CanChat: true, IssuedAt: now, ExpiresAt: now.Add(time.Hour)})
	if err != nil {
		t.Fatal(err)
	}
	parsed, err := jwt.Parse(token, func(token *jwt.Token) (any, error) { return publicKey, nil },
		jwt.WithValidMethods([]string{"EdDSA"}), jwt.WithAudience("ohlalalune-realtime"), jwt.WithExpirationRequired())
	if err != nil {
		t.Fatal(err)
	}
	if parsed.Header["kid"] != "key-1" || parsed.Claims.(jwt.MapClaims)["showId"] != "show" {
		t.Errorf("%+v %+v", parsed.Header, parsed.Claims)
	}
	if _, err := NewAdmissionSigner("key-1", "nonsense"); err == nil {
		t.Error("a broken key must be refused at start-up")
	}
}
