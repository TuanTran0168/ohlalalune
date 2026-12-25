// Command pretend-push stands in for the push services of browsers and for the
// browsers behind them, so that the real sender runs in every test. It reads
// what arrives as strictly as a phone would, and forgets everything when it stops.
//
//	POST   /devices                a new browser: its endpoint and keys
//	GET    /devices/{id}/messages  what that browser was told
//	DELETE /devices/{id}           the browser is gone; its endpoint answers 410
//	POST   /push/{id}              what the Director calls
package main

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"os"
	"os/signal"
	"strconv"
	"sync"
	"syscall"
	"time"
)

const (
	readHeaderTimeout = 5 * time.Second
	shutdownTimeout   = 3 * time.Second
	largestMessage    = 4096
	longestTopic      = 32
)

type services struct {
	origin  string // as the Director sees this program
	mutex   sync.Mutex
	devices map[string]*device
}

func main() {
	ctx, stop := signal.NotifyContext(context.Background(), os.Interrupt, syscall.SIGTERM)
	defer stop()
	origin := os.Getenv("ORIGIN")
	if origin == "" {
		log.Fatal("ORIGIN is required")
	}
	pretended := &services{origin: origin, devices: map[string]*device{}}
	server := &http.Server{Addr: ":8080", Handler: pretended.handler(), ReadHeaderTimeout: readHeaderTimeout}
	go func() {
		<-ctx.Done()
		closing, cancel := context.WithTimeout(context.Background(), shutdownTimeout)
		defer cancel()
		_ = server.Shutdown(closing)
	}()
	log.Print("the pretended push service is ready")
	if err := server.ListenAndServe(); !errors.Is(err, http.ErrServerClosed) {
		log.Fatal(err)
	}
}

func (services *services) handler() http.Handler {
	routes := http.NewServeMux()
	routes.HandleFunc("GET /healthz", func(http.ResponseWriter, *http.Request) {})
	routes.HandleFunc("POST /devices", services.create)
	routes.HandleFunc("GET /devices/{id}/messages", services.list)
	routes.HandleFunc("DELETE /devices/{id}", services.remove)
	routes.HandleFunc("POST /push/{id}", services.receive)
	return routes
}

func (services *services) create(response http.ResponseWriter, _ *http.Request) {
	created, err := newDevice()
	if err != nil {
		http.Error(response, err.Error(), http.StatusInternalServerError)
		return
	}
	services.mutex.Lock()
	defer services.mutex.Unlock()
	id := strconv.Itoa(len(services.devices) + 1)
	// A stack that was started again must not know the devices of the last one.
	id = strconv.FormatInt(time.Now().UnixNano(), 36) + "-" + id
	services.devices[id] = created
	writeJSON(response, map[string]string{
		"id": id, "endpoint": services.origin + "/push/" + id, "publicKey": created.publicKey(), "secret": encode(created.secret),
	})
}

func (services *services) list(response http.ResponseWriter, request *http.Request) {
	services.mutex.Lock()
	defer services.mutex.Unlock()
	found, isKnown := services.devices[request.PathValue("id")]
	if !isKnown {
		http.NotFound(response, request)
		return
	}
	writeJSON(response, map[string]any{"messages": found.messages})
}

func (services *services) remove(_ http.ResponseWriter, request *http.Request) {
	services.mutex.Lock()
	defer services.mutex.Unlock()
	if found, isKnown := services.devices[request.PathValue("id")]; isKnown {
		found.isGone = true
	}
}

func (services *services) receive(response http.ResponseWriter, request *http.Request) {
	body, err := io.ReadAll(io.LimitReader(request.Body, largestMessage+1))
	if err != nil {
		return
	}
	services.mutex.Lock()
	defer services.mutex.Unlock()
	found, isKnown := services.devices[request.PathValue("id")]
	if !isKnown || found.isGone {
		response.WriteHeader(http.StatusGone)
		return
	}
	if len(body) > largestMessage {
		response.WriteHeader(http.StatusRequestEntityTooLarge)
		return
	}
	if err := errors.Join(checkSender(request.Header.Get("Authorization"), services.origin), checkHeaders(request.Header)); err != nil {
		log.Printf("refused: %v", err)
		http.Error(response, err.Error(), http.StatusForbidden)
		return
	}
	text, err := found.open(body)
	if err != nil {
		log.Printf("unreadable: %v", err)
		http.Error(response, err.Error(), http.StatusBadRequest)
		return
	}
	found.keep(message{Topic: request.Header.Get("Topic"), Text: text})
	response.WriteHeader(http.StatusCreated)
}

func checkHeaders(headers http.Header) error {
	if _, err := strconv.ParseUint(headers.Get("TTL"), 10, 32); err != nil {
		return errors.New("TTL is missing or wrong")
	}
	if headers.Get("Content-Encoding") != "aes128gcm" {
		return errors.New("only aes128gcm is understood")
	}
	if len(headers.Get("Topic")) > longestTopic {
		return errors.New("the topic is too long")
	}
	return nil
}

func writeJSON(response http.ResponseWriter, body any) {
	response.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(response).Encode(body)
}
