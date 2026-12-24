package stripe

import (
	"bytes"
	"context"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strconv"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
)

type request struct {
	line, key string
	form      url.Values
}

// script answers one request after another and remembers what it was asked.
type script struct {
	answers []string // "<status> <body>"
	asked   []request
}

func (script *script) gateway(t *testing.T) Gateway {
	t.Helper()
	server := httptest.NewServer(http.HandlerFunc(func(response http.ResponseWriter, asked *http.Request) {
		if asked.Header.Get("Authorization") != "Bearer sk_test_key" || asked.Header.Get("Stripe-Version") != apiVersion {
			t.Errorf("headers: %v", asked.Header)
		}
		_ = asked.ParseForm()
		script.asked = append(script.asked, request{asked.Method + " " + asked.URL.Path, asked.Header.Get("Idempotency-Key"), asked.Form})
		status, body, _ := strings.Cut(script.answers[0], " ")
		script.answers = script.answers[1:]
		code, _ := strconv.Atoi(status)
		response.WriteHeader(code)
		_, _ = io.WriteString(response, body)
	}))
	t.Cleanup(server.Close)
	gateway, err := NewGateway(Settings{APIURL: server.URL, SecretKey: "sk_test_key", Origin: "https://lounge.example"})
	if err != nil {
		t.Fatal(err)
	}
	return gateway
}

func asked() payment.Payment {
	return payment.Payment{Request: payment.Request{
		ID: "order", Price: payment.Money{Amount: 120_000, Currency: "vnd"}, Description: "Đêm nhung đỏ", ReturnPath: "/shows/one", ExpiresAt: time.Unix(1_800_000_000, 0),
	}, ChargeID: "pi_1"}
}

func TestLiveKeysAreRefused(t *testing.T) {
	for _, key := range []string{"sk_live_1", "rk_live_1", "", "something"} {
		if _, err := NewGateway(Settings{SecretKey: key}); !errors.Is(err, ErrLiveKey) {
			t.Errorf("%q: %v", key, err)
		}
	}
}

func TestOpenAsksForTheRightMoney(t *testing.T) {
	script := &script{answers: []string{`200 {"id":"cs_1","url":"https://pay.example/cs_1","status":"open"}`}}
	session, err := script.gateway(t).Open(t.Context(), asked())
	if err != nil || session != (payment.Session{ID: "cs_1", PayURL: "https://pay.example/cs_1"}) {
		t.Fatalf("%+v, %v", session, err)
	}
	got := script.asked[0]
	if got.line != "POST /v1/checkout/sessions" || got.key != "open:order" {
		t.Errorf("%+v", got)
	}
	for name, want := range map[string]string{
		"client_reference_id": "order", "success_url": "https://lounge.example/shows/one?payment=sent", "line_items[0][price_data][unit_amount]": "120000",
		"line_items[0][price_data][currency]": "vnd", "expires_at": strconv.FormatInt(1_800_000_000+int64(pageOutlives.Seconds()), 10),
	} {
		if got.form.Get(name) != want {
			t.Errorf("%s: %q", name, got.form.Get(name))
		}
	}
}

func TestOnlyAFinalNoIsARefusal(t *testing.T) {
	for status, isFinal := range map[int]bool{400: true, 402: true, 404: true, 401: false, 403: false, 408: false, 409: false, 429: false, 500: false, 503: false} {
		script := &script{answers: []string{fmt.Sprintf(`%d {"error":{"type":"some_error"}}`, status)}}
		if _, err := script.gateway(t).Open(t.Context(), asked()); err == nil || errors.Is(err, application.ErrRefused) != isFinal {
			t.Errorf("%d: %v", status, err)
		}
	}
	script := &script{answers: []string{"404 <html>no such page</html>"}}
	if _, err := script.gateway(t).Open(t.Context(), asked()); err == nil || errors.Is(err, application.ErrRefused) {
		t.Errorf("a proxy was believed: %v", err)
	}
}

func TestAPageThatWasPaidCannotBeClosed(t *testing.T) {
	script := &script{answers: []string{
		`400 {"error":{"type":"invalid_request_error"}}`,
		`200 {"id":"cs_1","status":"complete","payment_status":"paid","payment_intent":"pi_1","client_reference_id":"order","amount_total":120000,"currency":"vnd"}`,
	}}
	seen, err := script.gateway(t).Close(t.Context(), "cs_1")
	if err != nil || seen != (payment.Observation{Session: payment.SessionPaid, PaymentID: "order", ChargeID: "pi_1", Price: asked().Price}) {
		t.Fatalf("%+v, %v", seen, err)
	}
}

func TestMoneyGoesBackOnce(t *testing.T) {
	for name, testCase := range map[string]struct {
		answers []string
		want    payment.RefundStatus
		calls   int
	}{
		"new":                 {[]string{`200 {"data":[]}`, `200 {"status":"succeeded"}`}, payment.RefundSucceeded, 2},
		"asked before":        {[]string{`200 {"data":[{"status":"pending","amount":120000}]}`}, payment.RefundPending, 1},
		"failed later":        {[]string{`200 {"data":[{"status":"failed","amount":120000}]}`}, payment.RefundFailed, 1},
		"a part went back":    {[]string{`200 {"data":[{"status":"succeeded","amount":20000}]}`, `200 {"status":"pending"}`}, payment.RefundPending, 2},
		"in two parts":        {[]string{`200 {"data":[{"status":"succeeded","amount":20000},{"status":"succeeded","amount":100000}]}`}, payment.RefundSucceeded, 1},
		"somebody was faster": {[]string{`200 {"data":[]}`, `400 {"error":{"code":"charge_already_refunded"}}`}, payment.RefundSucceeded, 2},
	} {
		script := &script{answers: testCase.answers}
		status, err := script.gateway(t).Refund(t.Context(), asked(), 3)
		if err != nil || status != testCase.want || len(script.asked) != testCase.calls {
			t.Errorf("%s: %s, %v, %+v", name, status, err, script.asked)
		}
		if testCase.calls == 2 && script.asked[1].key != "refund:order:3" {
			t.Errorf("%s: %q", name, script.asked[1].key)
		}
	}
}

func TestVisitReadsEveryPage(t *testing.T) {
	script := &script{answers: []string{
		`200 {"has_more":true,"data":[{"id":"cs_2","client_reference_id":"two"}]}`,
		`200 {"has_more":false,"data":[{"id":"cs_1","client_reference_id":"one","status":"expired"}]}`,
	}}
	var seen []string
	err := script.gateway(t).Visit(t.Context(), time.Unix(5, 0), func(found payment.Observation) error {
		seen = append(seen, found.PaymentID+":"+string(found.Session))
		return nil
	})
	if err != nil || strings.Join(seen, " ") != "two:open one:expired" || script.asked[1].form.Get("starting_after") != "cs_2" {
		t.Fatalf("%v, %v, %+v", seen, err, script.asked)
	}
}

type memoryBoard struct {
	notices []application.Notice
	err     error
}

func (board *memoryBoard) Nudge(_ context.Context, notice application.Notice) error {
	board.notices = append(board.notices, notice)
	return board.err
}

func TestNotifications(t *testing.T) {
	const secret = "whsec_test"
	now := time.Unix(1_800_000_000, 0)
	paid := `{"type":"checkout.session.completed","data":{"object":{"object":"checkout.session","client_reference_id":"order"}}}`
	signed := func(body, secret string, at time.Time) string {
		seconds := strconv.FormatInt(at.Unix(), 10)
		return "t=" + seconds + ",v0=ab,v1=" + hex.EncodeToString(sign(seconds, []byte(body), secret))
	}
	for name, testCase := range map[string]struct {
		body, signature string
		boardErr        error
		status          int
		want            []application.Notice
	}{
		"paid":           {paid, signed(paid, secret, now), nil, http.StatusNoContent, []application.Notice{{PaymentID: "order"}}},
		"two secrets":    {paid, signed(paid, "old", now) + "," + strings.SplitN(signed(paid, secret, now), ",", 3)[2], nil, http.StatusNoContent, []application.Notice{{PaymentID: "order"}}},
		"other secret":   {paid, signed(paid, "guess", now), nil, http.StatusBadRequest, nil},
		"changed body":   {paid + " ", signed(paid, secret, now), nil, http.StatusBadRequest, nil},
		"played again":   {paid, signed(paid, secret, now.Add(-signatureTolerance-time.Second)), nil, http.StatusBadRequest, nil},
		"no signature":   {paid, "", nil, http.StatusBadRequest, nil},
		"storage is off": {paid, signed(paid, secret, now), errors.New("off"), http.StatusServiceUnavailable, []application.Notice{{PaymentID: "order"}}},
	} {
		board := &memoryBoard{err: testCase.boardErr}
		request := httptest.NewRequestWithContext(t.Context(), http.MethodPost, NotificationPath, bytes.NewBufferString(testCase.body))
		request.Header.Set("Stripe-Signature", testCase.signature)
		response := httptest.NewRecorder()
		Notifications{Secret: secret, Board: board, Now: func() time.Time { return now }, Logger: slog.New(slog.DiscardHandler)}.ServeHTTP(response, request)
		if response.Code != testCase.status || fmt.Sprint(board.notices) != fmt.Sprint(testCase.want) {
			t.Errorf("%s: %d, %+v", name, response.Code, board.notices)
		}
	}
	if notice, isKnown := readNotice([]byte(`{"data":{"object":{"object":"refund","payment_intent":"pi_1"}}}`)); !isKnown || notice.ChargeID != "pi_1" {
		t.Errorf("a refund: %+v", notice)
	}
	if _, isKnown := readNotice([]byte(`{"data":{"object":{"object":"customer"}}}`)); isKnown {
		t.Error("nobody here knows customers")
	}
}
