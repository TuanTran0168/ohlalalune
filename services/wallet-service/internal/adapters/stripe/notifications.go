package stripe

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"strconv"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
)

// NotificationPath is the only address of the wallet the public can reach.
const NotificationPath = "/api/v1/payment-notifications"

const (
	maximumNotificationBytes = 64 << 10
	// signatureTolerance keeps a recorded notification from being played again.
	signatureTolerance = 5 * time.Minute
	nudgeLimit         = 5 * time.Second
	objectSession      = "checkout.session"
	objectRefund       = "refund"
)

var errBadSignature = errors.New("the signature is wrong or too old")

// Notifications is the bell at the door. Whoever rings it only makes the wallet
// ask Stripe earlier, so it does not matter when, how often or in which order.
type Notifications struct {
	Secret string
	Board  application.NoticeBoard
	Now    func() time.Time
	Logger *slog.Logger
}

func (notifications Notifications) ServeHTTP(response http.ResponseWriter, request *http.Request) {
	body, err := io.ReadAll(http.MaxBytesReader(response, request.Body, maximumNotificationBytes))
	if err != nil {
		http.Error(response, "too large", http.StatusRequestEntityTooLarge)
		return
	}
	if err := checkSignature(request.Header.Get("Stripe-Signature"), body, notifications.Secret, notifications.Now()); err != nil {
		notifications.Logger.Warn("a payment notification was refused", "error", err)
		http.Error(response, err.Error(), http.StatusBadRequest)
		return
	}
	notice, isKnown := readNotice(body)
	if isKnown {
		ctx, cancel := context.WithTimeout(request.Context(), nudgeLimit)
		defer cancel()
		if err := notifications.Board.Nudge(ctx, notice); err != nil {
			// Stripe rings again later.
			notifications.Logger.Warn("a payment notification was not kept", "error", err)
			http.Error(response, "try again", http.StatusServiceUnavailable)
			return
		}
	}
	response.WriteHeader(http.StatusNoContent)
}

func readNotice(body []byte) (notice application.Notice, isKnown bool) {
	var event struct {
		Data struct {
			Object struct {
				Object            string `json:"object"`
				ClientReferenceID string `json:"client_reference_id"`
				PaymentIntent     string `json:"payment_intent"`
			} `json:"object"`
		} `json:"data"`
	}
	if json.Unmarshal(body, &event) != nil {
		return notice, false
	}
	subject := event.Data.Object
	switch subject.Object {
	case objectSession:
		return application.Notice{PaymentID: subject.ClientReferenceID}, subject.ClientReferenceID != ""
	case objectRefund:
		return application.Notice{ChargeID: subject.PaymentIntent}, subject.PaymentIntent != ""
	default:
		return notice, false
	}
}

// checkSignature follows https://docs.stripe.com/webhooks: the header is
// "t=<seconds>,v1=<signature>,…", with one v1 for every secret in use.
func checkSignature(header string, body []byte, secret string, now time.Time) error {
	var sentAt string
	var signatures [][]byte
	for part := range strings.SplitSeq(header, ",") {
		name, value, _ := strings.Cut(strings.TrimSpace(part), "=")
		switch name {
		case "t":
			sentAt = value
		case "v1":
			if signature, err := hex.DecodeString(value); err == nil {
				signatures = append(signatures, signature)
			}
		}
	}
	seconds, err := strconv.ParseInt(sentAt, 10, 64)
	if err != nil || now.Sub(time.Unix(seconds, 0)).Abs() > signatureTolerance {
		return errBadSignature
	}
	expected := sign(sentAt, body, secret)
	for _, signature := range signatures {
		if hmac.Equal(signature, expected) {
			return nil
		}
	}
	return errBadSignature
}

func sign(sentAt string, body []byte, secret string) []byte {
	code := hmac.New(sha256.New, []byte(secret))
	code.Write([]byte(sentAt + "."))
	code.Write(body)
	return code.Sum(nil)
}
