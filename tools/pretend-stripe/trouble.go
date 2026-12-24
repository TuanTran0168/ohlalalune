package main

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"log"
	"net/http"
	"strconv"
	"time"
)

// trouble is switched on by a test:
//
//	curl -X PUT localhost:42400/trouble -d '{"losesNotifications": true}'
type trouble struct {
	LosesNotifications bool `json:"losesNotifications"`
	IsDown             bool `json:"isDown"`
}

func (bank *bank) makeTrouble(response http.ResponseWriter, request *http.Request) {
	var wanted trouble
	if err := json.NewDecoder(request.Body).Decode(&wanted); err != nil {
		http.Error(response, err.Error(), http.StatusBadRequest)
		return
	}
	bank.guard.Lock()
	bank.trouble = wanted
	bank.guard.Unlock()
	response.WriteHeader(http.StatusNoContent)
}

func (bank *bank) currentTrouble() trouble {
	bank.guard.Lock()
	defer bank.guard.Unlock()
	return bank.trouble
}

const (
	notificationLimit = 10 * time.Second
	repeatAfter       = 1500 * time.Millisecond
	deliveryAttempts  = 4
)

// bell sends notifications like Stripe does: signed, again when nobody opens,
// and now and then twice. Here always twice.
type bell struct {
	secret, address string
	isSilent        func() bool
}

func (bell bell) ring(kind string, object any) {
	body, err := json.Marshal(map[string]any{
		"id": newID("evt"), "object": "event", "type": kind, "created": time.Now().Unix(), "data": map[string]any{"object": object},
	})
	if err != nil {
		log.Printf("%s cannot be written: %v", kind, err)
		return
	}
	go bell.deliver(kind, body)
	time.AfterFunc(repeatAfter, func() { bell.deliver(kind, body) })
}

func (bell bell) deliver(kind string, body []byte) {
	for attempt := range deliveryAttempts {
		if bell.isSilent() {
			return
		}
		if bell.send(body) {
			return
		}
		time.Sleep(time.Second << attempt)
	}
	log.Printf("nobody took %s", kind)
}

func (bell bell) send(body []byte) bool {
	ctx, cancel := context.WithTimeout(context.Background(), notificationLimit)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, bell.address, bytes.NewReader(body))
	if err != nil {
		return false
	}
	sentAt := strconv.FormatInt(time.Now().Unix(), 10)
	code := hmac.New(sha256.New, []byte(bell.secret))
	code.Write([]byte(sentAt + "."))
	code.Write(body)
	request.Header.Set("Content-Type", "application/json")
	request.Header.Set("Stripe-Signature", "t="+sentAt+",v1="+hex.EncodeToString(code.Sum(nil)))
	response, err := http.DefaultClient.Do(request)
	if err != nil {
		return false
	}
	_ = response.Body.Close()
	return response.StatusCode < http.StatusMultipleChoices
}
