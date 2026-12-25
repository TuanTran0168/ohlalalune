package push

import (
	"crypto/ecdh"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

// The worked example of RFC 8291, appendix A.
const (
	exampleText      = "V2hlbiBJIGdyb3cgdXAsIEkgd2FudCB0byBiZSBhIHdhdGVybWVsb24"
	exampleSender    = "yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw"
	exampleReader    = "BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4"
	exampleSecret    = "BTBZMqHH6r4Tts7J_aSIgg"
	exampleSalt      = "DGv6ra1nlYgDCS1FRnbzlw"
	exampleHeader    = "DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8"
	exampleEncrypted = "8pfeW0KbunFT06SuDKoJH9Ql87S1QUrdirN6GcG7sFz1y1sqLgVi1VhjVkHsUoEsbI_0LpXMuGvnzQ"

	testKey = "c9f58f89813e9f8e872e71f42aa64e1757c9254dcc62b72ddc010bb4043ea11c"
)

func bytesOf(t *testing.T, text string) []byte {
	t.Helper()
	decoded, err := base64.RawURLEncoding.DecodeString(text)
	if err != nil {
		t.Fatal(err)
	}
	return decoded
}

func TestEncryptsLikeTheExampleOfTheStandard(t *testing.T) {
	once, err := ecdh.P256().NewPrivateKey(bytesOf(t, exampleSender))
	if err != nil {
		t.Fatal(err)
	}
	publicKey, err := ecdh.P256().NewPublicKey(bytesOf(t, exampleReader))
	if err != nil {
		t.Fatal(err)
	}
	sealed, err := seal(bytesOf(t, exampleText), recipient{publicKey, bytesOf(t, exampleSecret)}, once, bytesOf(t, exampleSalt))
	if err != nil {
		t.Fatal(err)
	}
	if expected := slices.Concat(bytesOf(t, exampleHeader), bytesOf(t, exampleEncrypted)); !slices.Equal(sealed, expected) {
		t.Errorf("got %s", base64.RawURLEncoding.EncodeToString(sealed))
	}
}

func newSender(t *testing.T, services ...string) *Sender {
	t.Helper()
	sender, err := NewSender(Settings{PrivateKey: testKey, Origin: "https://lounge.example.org", ExtraServices: services})
	if err != nil {
		t.Fatal(err)
	}
	return sender
}

func deviceAt(endpoint string) notice.Device {
	return notice.Device{Endpoint: endpoint, PublicKey: exampleReader, Secret: exampleSecret, TimeZone: "Europe/Paris"}
}

func TestOnlyKnownPushServicesAreCalled(t *testing.T) {
	sender := newSender(t)
	for _, endpoint := range []string{
		"https://fcm.googleapis.com/fcm/send/abc", "https://updates.push.services.mozilla.com/wpush/v2/abc",
		"https://web.push.apple.com/abc", "https://wns2-par02p.notify.windows.com/w/?token=abc",
	} {
		if err := sender.Accepts(deviceAt(endpoint)); err != nil {
			t.Errorf("%s: %v", endpoint, err)
		}
	}
	for _, endpoint := range []string{
		"http://fcm.googleapis.com/abc", "https://fcm.googleapis.com:8443/abc", "https://fcm.googleapis.com.example.org/abc",
		"https://someone@fcm.googleapis.com/abc", "https://evilpush.apple.com/abc", "https://push.apple.com/abc",
		"http://169.254.169.254/latest", "http://postgres:5432", "https://localhost/abc", "file:///etc/passwd", "abc", "",
	} {
		if err := sender.Accepts(deviceAt(endpoint)); !errors.Is(err, notice.ErrInvalidDevice) {
			t.Errorf("%s: %v", endpoint, err)
		}
	}
	for _, device := range []notice.Device{
		{Endpoint: "https://web.push.apple.com/abc", PublicKey: exampleReader, Secret: "c2hvcnQ"},
		{Endpoint: "https://web.push.apple.com/abc", PublicKey: exampleSecret, Secret: exampleSecret},
	} {
		if err := sender.Accepts(device); !errors.Is(err, notice.ErrInvalidDevice) {
			t.Errorf("keys that cannot be right: %v", err)
		}
	}
}

func TestSaysWhoIsSendingAndHowLongItMatters(t *testing.T) {
	var request *http.Request
	service := httptest.NewServer(http.HandlerFunc(func(response http.ResponseWriter, received *http.Request) {
		request = received
		response.WriteHeader(http.StatusCreated)
	}))
	defer service.Close()
	sender := newSender(t, service.URL)
	push := application.Push{
		NoticeID: "0194d3c0-1111-7222-8333-444455556666", Kind: notice.EveningReminder, ShowID: "show", ShowTitle: "Đêm nhung đỏ",
		StartsAt: time.Now().Add(time.Hour), UsefulUntil: time.Now().Add(time.Hour), Device: deviceAt(service.URL + "/abc"),
	}
	if err := sender.Send(t.Context(), push); err != nil {
		t.Fatal(err)
	}
	headers := request.Header
	if headers.Get("Content-Encoding") != "aes128gcm" || headers.Get("Urgency") != "high" || headers.Get("Topic") != "0194d3c0111172228333444455556666" {
		t.Errorf("%v", headers)
	}
	if lifetime := headers.Get("TTL"); lifetime != "3599" && lifetime != "3600" {
		t.Errorf("lives for %s seconds", lifetime)
	}
	proof, publicKey, _ := strings.Cut(strings.TrimPrefix(headers.Get("Authorization"), "vapid t="), ", k=")
	if publicKey != sender.PublicKey() {
		t.Errorf("another key: %s", publicKey)
	}
	token, err := jwt.Parse(proof, func(*jwt.Token) (any, error) { return &sender.key.PublicKey, nil },
		jwt.WithAudience(service.URL), jwt.WithSubject("https://lounge.example.org"), jwt.WithExpirationRequired(), jwt.WithValidMethods([]string{"ES256"}))
	if err != nil || !token.Valid {
		t.Errorf("the proof: %v", err)
	}
}

func TestTellsABrowserThatIsGoneFromAServiceThatIsBusy(t *testing.T) {
	status := 0
	service := httptest.NewServer(http.HandlerFunc(func(response http.ResponseWriter, _ *http.Request) {
		if status == http.StatusFound {
			response.Header().Set("Location", "http://127.0.0.1:1/inside")
		}
		response.WriteHeader(status)
	}))
	defer service.Close()
	sender := newSender(t, service.URL)
	greet := func() error { return sender.Greet(t.Context(), deviceAt(service.URL+"/the-secret-address")) }
	for answer, expected := range map[int]error{
		http.StatusGone: notice.ErrNoDevice, http.StatusNotFound: notice.ErrNoDevice, http.StatusBadRequest: application.ErrPushRefused,
		http.StatusForbidden: application.ErrPushRefused, http.StatusFound: application.ErrPushRefused,
	} {
		status = answer
		if err := greet(); !errors.Is(err, expected) {
			t.Errorf("%d: %v", answer, err)
		}
	}
	for _, status = range []int{http.StatusTooManyRequests, http.StatusServiceUnavailable} {
		if err := greet(); err == nil || errors.Is(err, notice.ErrNoDevice) || errors.Is(err, application.ErrPushRefused) {
			t.Errorf("%d must be tried again: %v", status, err)
		}
	}
	service.Close()
	if err := greet(); err == nil || strings.Contains(err.Error(), "the-secret-address") {
		t.Errorf("the endpoint must not reach the log: %v", err)
	}
}
