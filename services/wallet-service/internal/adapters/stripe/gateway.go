// Package stripe takes money through Stripe Checkout. Stripe draws the page on
// which a card is entered, so no card number ever comes near this system.
package stripe

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
)

const (
	// apiVersion is the one this adapter was written for. Without it the answers
	// would change with a setting in somebody's account.
	apiVersion   = "2026-12-16.endive"
	callLimit    = 10 * time.Second
	maximumBytes = 1 << 20
	pageSize     = 100
	// pageOutlives is how much longer a page may live than a payment. Stripe does
	// not accept less than 30 minutes, also for the last retry.
	pageOutlives = 35 * time.Minute

	codeAlreadyRefunded = "charge_already_refunded"
)

var ErrLiveKey = errors.New("only test keys are accepted: guests have no accounts yet, so real money must not be taken")

// paidMark tells the lounge that the payer sent the payment, so that it does not
// offer to pay again. It proves nothing: only the gateway's own word does.
const paidMark = "?payment=sent"

type Settings struct {
	APIURL        string
	SecretKey     string
	WebhookSecret string
	// Origin is the address of the lounge, where payers come back to.
	Origin string
}

type Gateway struct {
	settings Settings
	client   *http.Client
}

func NewGateway(settings Settings) (Gateway, error) {
	if !strings.HasPrefix(settings.SecretKey, "sk_test_") && !strings.HasPrefix(settings.SecretKey, "rk_test_") {
		return Gateway{}, ErrLiveKey
	}
	return Gateway{settings, &http.Client{Timeout: callLimit}}, nil
}

type session struct {
	ID                string `json:"id"`
	URL               string `json:"url"`
	Status            string `json:"status"`
	PaymentStatus     string `json:"payment_status"`
	PaymentIntent     string `json:"payment_intent"`
	ClientReferenceID string `json:"client_reference_id"`
	AmountTotal       int64  `json:"amount_total"`
	Currency          string `json:"currency"`
}

func (found session) observation() payment.Observation {
	seen := payment.Observation{
		Session: payment.SessionOpen, PaymentID: found.ClientReferenceID, Price: payment.Money{Amount: found.AmountTotal, Currency: found.Currency},
	}
	switch {
	case found.PaymentStatus == "paid":
		seen.Session, seen.ChargeID = payment.SessionPaid, found.PaymentIntent
	case found.Status == "expired":
		seen.Session = payment.SessionExpired
	}
	return seen
}

func (gateway Gateway) Open(ctx context.Context, asked payment.Payment) (payment.Session, error) {
	returnURL := gateway.settings.Origin + asked.ReturnPath
	form := url.Values{
		"mode":                                   {"payment"},
		"payment_method_types[0]":                {"card"}, // answers at once; a bank transfer could take days
		"client_reference_id":                    {asked.ID},
		"success_url":                            {returnURL + paidMark},
		"cancel_url":                             {returnURL},
		"expires_at":                             {strconv.FormatInt(asked.ExpiresAt.Add(pageOutlives).Unix(), 10)},
		"line_items[0][quantity]":                {"1"},
		"line_items[0][price_data][currency]":    {asked.Price.Currency},
		"line_items[0][price_data][unit_amount]": {strconv.FormatInt(asked.Price.Amount, 10)},
		"line_items[0][price_data][product_data][name]": {asked.Description},
	}
	// The key never changes, whatever goes wrong: a second page for the same
	// payment would be a second chance to pay for it.
	opened, err := call[session](ctx, gateway, http.MethodPost, "/v1/checkout/sessions", form, "open:"+asked.ID)
	return payment.Session{ID: opened.ID, PayURL: opened.URL}, err
}

func (gateway Gateway) Look(ctx context.Context, sessionID string) (payment.Observation, error) {
	found, err := call[session](ctx, gateway, http.MethodGet, "/v1/checkout/sessions/"+url.PathEscape(sessionID), nil, "")
	return found.observation(), err
}

func (gateway Gateway) Close(ctx context.Context, sessionID string) (payment.Observation, error) {
	closed, err := call[session](ctx, gateway, http.MethodPost, "/v1/checkout/sessions/"+url.PathEscape(sessionID)+"/expire", nil, "")
	if errors.Is(err, application.ErrRefused) {
		// Only an open page can be closed, so it was paid or has ended already.
		return gateway.Look(ctx, sessionID)
	}
	return closed.observation(), err
}

type refund struct {
	Amount int64  `json:"amount"`
	Status string `json:"status"`
}

func (found refund) status() payment.RefundStatus {
	switch found.Status {
	case "succeeded":
		return payment.RefundSucceeded
	case "failed", "canceled":
		return payment.RefundFailed
	default: // pending, requires_action
		return payment.RefundPending
	}
}

type list[Item any] struct {
	Data    []Item `json:"data"`
	HasMore bool   `json:"has_more"`
}

// sumUp tells what became of the refunds that exist. Somebody may have returned
// a part of the money on the pages of Stripe; then the rest is still owed.
func sumUp(refunds []refund, owed int64) (status payment.RefundStatus, isSettled bool) {
	status = payment.RefundSucceeded
	hasFailed := false
	for _, found := range refunds {
		switch found.status() {
		case payment.RefundFailed:
			hasFailed = true
			continue
		case payment.RefundPending:
			status = payment.RefundPending
		case payment.RefundSucceeded:
		}
		owed -= found.Amount
	}
	switch {
	case owed <= 0:
		return status, true
	case hasFailed:
		return payment.RefundFailed, true
	default:
		return "", false
	}
}

// Refund looks before it asks, so it may be called at any time after the money
// went back as well.
func (gateway Gateway) Refund(ctx context.Context, paid payment.Payment, attempt int) (payment.RefundStatus, error) {
	existing, err := call[list[refund]](ctx, gateway, http.MethodGet, "/v1/refunds?"+url.Values{"payment_intent": {paid.ChargeID}, "limit": {strconv.Itoa(pageSize)}}.Encode(), nil, "")
	if err != nil {
		return "", err
	}
	if status, isSettled := sumUp(existing.Data, paid.Price.Amount); isSettled {
		return status, nil
	}
	// Stripe repeats even a server error for the same key, so every attempt has a
	// new one. It never returns more than was paid, so this cannot pay twice.
	key := fmt.Sprintf("refund:%s:%d", paid.ID, attempt)
	created, err := call[refund](ctx, gateway, http.MethodPost, "/v1/refunds", url.Values{"payment_intent": {paid.ChargeID}}, key)
	var problem apiError
	if errors.As(err, &problem) && problem.Code == codeAlreadyRefunded {
		return payment.RefundSucceeded, nil
	}
	return created.status(), err
}

func (gateway Gateway) Visit(ctx context.Context, since time.Time, visit func(payment.Observation) error) error {
	query := url.Values{"limit": {strconv.Itoa(pageSize)}, "created[gte]": {strconv.FormatInt(since.Unix(), 10)}}
	for {
		page, err := call[list[session]](ctx, gateway, http.MethodGet, "/v1/checkout/sessions?"+query.Encode(), nil, "")
		if err != nil {
			return err
		}
		for _, found := range page.Data {
			if err := visit(found.observation()); err != nil {
				return err
			}
		}
		if !page.HasMore || len(page.Data) == 0 {
			return nil
		}
		query.Set("starting_after", page.Data[len(page.Data)-1].ID)
	}
}

type apiError struct {
	HTTPStatus int
	Type       string `json:"type"`
	Code       string `json:"code"`
}

func (problem apiError) Error() string {
	return fmt.Sprintf("stripe answered %d (%s, %s)", problem.HTTPStatus, problem.Type, problem.Code)
}

// Is tells a final "no" from trouble that passes: a rate limit, a request with
// the same key still under way, a wrong key that somebody will correct. A "no"
// without Stripe's words comes from something in between, such as a proxy.
func (problem apiError) Is(target error) bool {
	if target != application.ErrRefused || problem.Type == "" {
		return false
	}
	switch problem.HTTPStatus {
	case http.StatusUnauthorized, http.StatusForbidden, http.StatusRequestTimeout, http.StatusConflict, http.StatusTooManyRequests:
		return false
	default:
		return problem.HTTPStatus < http.StatusInternalServerError
	}
}

func call[Answer any](ctx context.Context, gateway Gateway, method, path string, form url.Values, idempotencyKey string) (answer Answer, err error) {
	request, err := http.NewRequestWithContext(ctx, method, gateway.settings.APIURL+path, strings.NewReader(form.Encode()))
	if err != nil {
		return answer, err
	}
	request.Header.Set("Authorization", "Bearer "+gateway.settings.SecretKey)
	request.Header.Set("Stripe-Version", apiVersion)
	if method == http.MethodPost {
		request.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	}
	if idempotencyKey != "" {
		request.Header.Set("Idempotency-Key", idempotencyKey)
	}
	response, err := gateway.client.Do(request)
	if err != nil {
		return answer, err
	}
	defer response.Body.Close()
	body := json.NewDecoder(io.LimitReader(response.Body, maximumBytes))
	if response.StatusCode >= http.StatusMultipleChoices {
		var problem struct {
			Error apiError `json:"error"`
		}
		_ = body.Decode(&problem) // a proxy may answer with a page, which leaves this empty
		problem.Error.HTTPStatus = response.StatusCode
		return answer, problem.Error
	}
	return answer, body.Decode(&answer)
}
