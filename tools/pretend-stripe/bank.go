package main

import (
	"crypto/rand"
	"encoding/json"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"sync"
	"time"
)

type settings struct {
	SecretKey, WebhookSecret, NotificationURL, PublicURL string
}

type session struct {
	Object            string `json:"object"`
	ID                string `json:"id"`
	URL               string `json:"url,omitempty"`
	Status            string `json:"status"`
	PaymentStatus     string `json:"payment_status"`
	PaymentIntent     string `json:"payment_intent,omitempty"`
	ClientReferenceID string `json:"client_reference_id"`
	AmountTotal       int64  `json:"amount_total"`
	Currency          string `json:"currency"`
	Created           int64  `json:"created"`
	ExpiresAt         int64  `json:"expires_at"`

	name, successURL, cancelURL string
	refusesRefunds              bool
}

type refund struct {
	Object        string `json:"object"`
	ID            string `json:"id"`
	Amount        int64  `json:"amount"`
	Status        string `json:"status"`
	PaymentIntent string `json:"payment_intent"`
}

// answer is what a request with a key got, word for word.
type answer struct {
	request string
	status  int
	body    []byte
}

type bank struct {
	settings settings
	bell     bell

	guard    sync.Mutex
	sessions []*session // in the order they were opened
	refunds  []*refund
	answers  map[string]answer
	trouble  trouble
}

func newBank(settings settings) *bank {
	bank := &bank{settings: settings, answers: map[string]answer{}}
	bank.bell = bell{secret: settings.WebhookSecret, address: settings.NotificationURL, isSilent: func() bool { return bank.currentTrouble().LosesNotifications }}
	return bank
}

func (bank *bank) handler() http.Handler {
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(response http.ResponseWriter, _ *http.Request) { response.WriteHeader(http.StatusNoContent) })
	mux.Handle("POST /v1/checkout/sessions", bank.api(bank.openSession))
	mux.Handle("GET /v1/checkout/sessions", bank.api(bank.listSessions))
	mux.Handle("GET /v1/checkout/sessions/{id}", bank.api(bank.readSession))
	mux.Handle("POST /v1/checkout/sessions/{id}/expire", bank.api(bank.expireSession))
	mux.Handle("POST /v1/refunds", bank.api(bank.createRefund))
	mux.Handle("GET /v1/refunds", bank.api(bank.listRefunds))
	mux.HandleFunc("GET /pay/{id}", bank.showPage)
	mux.HandleFunc("POST /pay/{id}", bank.pressButton)
	mux.HandleFunc("PUT /trouble", bank.makeTrouble)
	return mux
}

type problem struct {
	status        int
	kind, code    string
	parameterName string
}

func invalid(parameter string) *problem {
	return &problem{http.StatusBadRequest, "invalid_request_error", "parameter_invalid", parameter}
}

type call func(request *http.Request, form url.Values) (any, *problem)

// api does what all of Stripe's addresses have in common.
func (bank *bank) api(do call) http.Handler {
	return http.HandlerFunc(func(response http.ResponseWriter, request *http.Request) {
		if bank.currentTrouble().IsDown {
			http.Error(response, "down", http.StatusServiceUnavailable)
			return
		}
		if request.Header.Get("Authorization") != "Bearer "+bank.settings.SecretKey {
			write(response, encode(nil, &problem{http.StatusUnauthorized, "invalid_request_error", "", ""}))
			return
		}
		if err := request.ParseForm(); err != nil {
			write(response, encode(nil, invalid("")))
			return
		}
		bank.guard.Lock()
		defer bank.guard.Unlock()
		key, fingerprint := request.Header.Get("Idempotency-Key"), request.URL.Path+"?"+request.PostForm.Encode()
		if known, exists := bank.answers[key]; exists && key != "" {
			if known.request != fingerprint {
				write(response, encode(nil, &problem{http.StatusBadRequest, "idempotency_error", "", ""}))
				return
			}
			response.Header().Set("Idempotent-Replayed", "true")
			write(response, known)
			return
		}
		result := encode(do(request, request.Form))
		result.request = fingerprint
		if key != "" {
			bank.answers[key] = result
		}
		write(response, result)
	})
}

func encode(result any, trouble *problem) answer {
	status := http.StatusOK
	if trouble != nil {
		status = trouble.status
		result = map[string]any{"error": map[string]string{"type": trouble.kind, "code": trouble.code, "param": trouble.parameterName}}
	}
	body, _ := json.Marshal(result)
	return answer{status: status, body: body}
}

func write(response http.ResponseWriter, result answer) {
	response.Header().Set("Content-Type", "application/json")
	response.WriteHeader(result.status)
	_, _ = response.Write(result.body)
}

func newID(prefix string) string { return prefix + "_test_" + rand.Text() }

const (
	shortestLife = 30 * time.Minute
	longestLife  = 24 * time.Hour
)

func (bank *bank) openSession(_ *http.Request, form url.Values) (any, *problem) {
	now := time.Now()
	amount, amountErr := strconv.ParseInt(form.Get("line_items[0][price_data][unit_amount]"), 10, 64)
	expiresAt, expiryErr := strconv.ParseInt(form.Get("expires_at"), 10, 64)
	life := time.Unix(expiresAt, 0).Sub(now)
	switch {
	case form.Get("mode") != "payment":
		return nil, invalid("mode")
	case amountErr != nil || amount < 1:
		return nil, invalid("line_items[0][price_data][unit_amount]")
	case form.Get("line_items[0][quantity]") != "1":
		return nil, invalid("line_items[0][quantity]")
	case form.Get("line_items[0][price_data][product_data][name]") == "":
		return nil, invalid("line_items[0][price_data][product_data][name]")
	case len(form.Get("line_items[0][price_data][currency]")) != 3:
		return nil, invalid("line_items[0][price_data][currency]")
	case !strings.HasPrefix(form.Get("success_url"), "http"):
		return nil, invalid("success_url")
	case expiryErr != nil || life < shortestLife || life > longestLife:
		return nil, invalid("expires_at")
	}
	opened := &session{
		Object: "checkout.session", ID: newID("cs"), Status: "open", PaymentStatus: "unpaid", ClientReferenceID: form.Get("client_reference_id"),
		AmountTotal: amount, Currency: form.Get("line_items[0][price_data][currency]"), Created: now.Unix(), ExpiresAt: expiresAt,
		name: form.Get("line_items[0][price_data][product_data][name]"), successURL: form.Get("success_url"), cancelURL: form.Get("cancel_url"),
	}
	opened.URL = bank.settings.PublicURL + "/pay/" + opened.ID
	bank.sessions = append(bank.sessions, opened)
	return opened, nil
}

func (bank *bank) find(id string) (*session, *problem) {
	for _, found := range bank.sessions {
		if found.ID == id {
			if found.Status == "open" && time.Now().Unix() >= found.ExpiresAt {
				found.end()
			}
			return found, nil
		}
	}
	return nil, &problem{http.StatusNotFound, "invalid_request_error", "resource_missing", "id"}
}

func (found *session) end() { found.Status, found.URL = "expired", "" }

func (bank *bank) readSession(request *http.Request, _ url.Values) (any, *problem) {
	found, trouble := bank.find(request.PathValue("id"))
	return found, trouble
}

func (bank *bank) expireSession(request *http.Request, _ url.Values) (any, *problem) {
	found, trouble := bank.find(request.PathValue("id"))
	if trouble != nil {
		return nil, trouble
	}
	if found.Status != "open" {
		return nil, invalid("session")
	}
	found.end()
	bank.bell.ring("checkout.session.expired", *found)
	return found, nil
}

const defaultLimit = 10

// listSessions starts with the newest, like Stripe.
func (bank *bank) listSessions(_ *http.Request, form url.Values) (any, *problem) {
	limit, err := strconv.Atoi(form.Get("limit"))
	if err != nil {
		limit = defaultLimit
	}
	since, _ := strconv.ParseInt(form.Get("created[gte]"), 10, 64)
	after, isPast := form.Get("starting_after"), form.Get("starting_after") == ""
	page, hasMore := []*session{}, false
	for index := len(bank.sessions) - 1; index >= 0; index-- {
		found := bank.sessions[index]
		if !isPast {
			isPast = found.ID == after
			continue
		}
		if found.Created < since {
			continue
		}
		if len(page) == limit {
			hasMore = true
			break
		}
		page = append(page, found)
	}
	return map[string]any{"object": "list", "data": page, "has_more": hasMore}, nil
}

func (bank *bank) createRefund(_ *http.Request, form url.Values) (any, *problem) {
	intent := form.Get("payment_intent")
	for _, paid := range bank.sessions {
		if paid.PaymentIntent != intent || intent == "" {
			continue
		}
		for _, earlier := range bank.refunds {
			if earlier.PaymentIntent == intent && earlier.Status != "failed" {
				return nil, &problem{http.StatusBadRequest, "invalid_request_error", "charge_already_refunded", ""}
			}
		}
		created := &refund{Object: "refund", ID: newID("re"), Amount: paid.AmountTotal, Status: "succeeded", PaymentIntent: intent}
		bank.refunds = append(bank.refunds, created)
		bank.bell.ring("refund.created", *created)
		if paid.refusesRefunds {
			// Like the test card that Stripe has for this: first yes, then no.
			time.AfterFunc(changeOfMind, func() { bank.failRefund(created) })
		}
		return *created, nil
	}
	return nil, &problem{http.StatusNotFound, "invalid_request_error", "resource_missing", "payment_intent"}
}

const changeOfMind = 3 * time.Second

func (bank *bank) failRefund(created *refund) {
	bank.guard.Lock()
	defer bank.guard.Unlock()
	created.Status = "failed"
	bank.bell.ring("refund.failed", *created)
}

func (bank *bank) listRefunds(_ *http.Request, form url.Values) (any, *problem) {
	found := []*refund{}
	for index := len(bank.refunds) - 1; index >= 0; index-- {
		if bank.refunds[index].PaymentIntent == form.Get("payment_intent") {
			found = append(found, bank.refunds[index])
		}
	}
	return map[string]any{"object": "list", "data": found, "has_more": false}, nil
}
