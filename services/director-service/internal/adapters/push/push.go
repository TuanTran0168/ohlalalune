// Package push reaches browsers that may be closed, through the push service
// of whoever made them (RFC 8030). The service cannot read what it carries.
package push

import (
	"bytes"
	"context"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/rand"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/words"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

const (
	// sendLimit is shorter than what a browser waits for its greeting.
	sendLimit = 6 * time.Second
	// proofLifetime may be a day at most.
	proofLifetime    = 12 * time.Hour
	greetingLifetime = 5 * time.Minute
	greetingTopic    = "greeting"
	longestAnswer    = 4096
	anySubdomain     = "*."

	urgent     = "high" // also reaches a phone that lies on the table
	notUrgent  = "normal"
	encoding   = "aes128gcm"
	kindOfBody = "application/octet-stream"
)

// knownServices belong to Chrome, Edge, Opera and Samsung; Firefox; Safari;
// and older versions of Edge. A browser names its own service, so without this
// list anybody could make the Director call any address.
var knownServices = []string{
	"https://fcm.googleapis.com",
	"https://*.push.services.mozilla.com",
	"https://*.push.apple.com",
	"https://*.notify.windows.com",
}

type Settings struct {
	// PrivateKey is 32 random bytes in hexadecimal, from which browsers know this
	// house. With another key every browser has to be asked again.
	PrivateKey string
	// Origin of the site: whom a push service turns to when something is wrong.
	Origin string
	// ExtraServices are origins besides the known ones, like https://push.example.org.
	ExtraServices []string
}

type Sender struct {
	origin    string
	key       *ecdsa.PrivateKey
	publicKey string
	services  []*url.URL
	client    *http.Client
}

func NewSender(settings Settings) (*Sender, error) {
	raw, err := hex.DecodeString(settings.PrivateKey)
	if err != nil {
		return nil, errors.New("the key for push services must be 64 hexadecimal digits") // without the key itself
	}
	key, err := ecdsa.ParseRawPrivateKey(elliptic.P256(), raw)
	if err != nil {
		return nil, errors.New("the key for push services must be 32 random bytes")
	}
	if settings.Origin == "" {
		return nil, errors.New("push services want to know the address of the site")
	}
	public, err := key.PublicKey.Bytes()
	if err != nil {
		return nil, err
	}
	sender := &Sender{
		origin: settings.Origin, key: key, publicKey: base64.RawURLEncoding.EncodeToString(public),
		client: &http.Client{
			Timeout: sendLimit,
			// A known service must not lead to an unknown address.
			CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		},
	}
	for _, address := range append(settings.ExtraServices, knownServices...) {
		service, err := url.Parse(address)
		if err != nil || service.Host == "" {
			return nil, fmt.Errorf("%q is not the address of a push service", address)
		}
		sender.services = append(sender.services, service)
	}
	return sender, nil
}

func (sender *Sender) PublicKey() string { return sender.publicKey }

func (sender *Sender) Accepts(device notice.Device) error {
	_, _, err := sender.read(device)
	return err
}

func (sender *Sender) read(device notice.Device) (*url.URL, recipient, error) {
	endpoint, err := url.Parse(device.Endpoint)
	if err != nil || endpoint.User != nil || !sender.isKnown(endpoint) {
		return nil, recipient{}, notice.ErrInvalidDevice
	}
	point, pointProblem := decode(device.PublicKey)
	secret, secretProblem := decode(device.Secret)
	if errors.Join(pointProblem, secretProblem) != nil || len(secret) != saltLength {
		return nil, recipient{}, notice.ErrInvalidDevice
	}
	publicKey, err := ecdh.P256().NewPublicKey(point)
	if err != nil {
		return nil, recipient{}, notice.ErrInvalidDevice
	}
	return endpoint, recipient{publicKey, secret}, nil
}

func (sender *Sender) isKnown(endpoint *url.URL) bool {
	for _, service := range sender.services {
		if endpoint.Scheme != service.Scheme {
			continue
		}
		parent, hasSubdomains := strings.CutPrefix(service.Host, anySubdomain)
		if endpoint.Host == service.Host || hasSubdomains && strings.HasSuffix(endpoint.Host, "."+parent) {
			return true
		}
	}
	return false
}

// decode takes base64url with and without its padding: browsers differ.
func decode(text string) ([]byte, error) {
	return base64.RawURLEncoding.DecodeString(strings.TrimRight(text, "="))
}

// message is what the service worker of the lounge reads.
type message struct {
	Title string `json:"title"`
	Body  string `json:"body"`
	Path  string `json:"path"`
	// Tag is the same for every attempt, so that a notice that arrives twice is shown once.
	Tag string `json:"tag"`
}

type delivery struct {
	message  message
	topic    string
	urgency  string
	lifetime time.Duration
}

func (sender *Sender) Greet(ctx context.Context, device notice.Device) error {
	return sender.deliver(ctx, device, delivery{
		message: message{Title: words.GreetingTitle, Body: words.GreetingText, Path: "/notices", Tag: greetingTopic},
		topic:   greetingTopic, urgency: urgent, lifetime: greetingLifetime,
	})
}

func (sender *Sender) Send(ctx context.Context, push application.Push) error {
	news, isKnown := words.About(push.Kind, push.ShowID, push.ShowTitle, words.Hour(push.StartsAt, push.Device.TimeZone), push.Subject)
	if !isKnown {
		return fmt.Errorf("%w: there are no words for %q", application.ErrPushRefused, push.Kind)
	}
	urgency := urgent
	if push.Kind == notice.TicketIssued {
		urgency = notUrgent
	}
	return sender.deliver(ctx, push.Device, delivery{
		message: message{Title: news.Title, Body: news.Text, Path: news.Path, Tag: push.NoticeID},
		// A topic has 32 characters at most, which is an identifier without its dashes.
		topic: strings.ReplaceAll(push.NoticeID, "-", ""), urgency: urgency, lifetime: time.Until(push.UsefulUntil),
	})
}

func (sender *Sender) deliver(ctx context.Context, device notice.Device, sent delivery) error {
	endpoint, reader, err := sender.read(device)
	if err != nil {
		return notice.ErrNoDevice // its service was taken off the list
	}
	body, err := sealMessage(sent.message, reader)
	if err != nil {
		return fmt.Errorf("%w: %w", application.ErrPushRefused, err)
	}
	proof, err := sender.prove(endpoint)
	if err != nil {
		return err
	}
	ctx, cancel := context.WithTimeout(ctx, sendLimit)
	defer cancel()
	request, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint.String(), bytes.NewReader(body))
	if err != nil {
		return notice.ErrNoDevice
	}
	request.Header.Set("Authorization", proof)
	request.Header.Set("Content-Type", kindOfBody)
	request.Header.Set("Content-Encoding", encoding)
	request.Header.Set("TTL", strconv.Itoa(max(0, int(sent.lifetime.Seconds()))))
	request.Header.Set("Urgency", sent.urgency)
	request.Header.Set("Topic", sent.topic)
	answer, err := sender.client.Do(request)
	if err != nil {
		return withoutEndpoint(err)
	}
	defer func() { _ = answer.Body.Close() }()
	_, _ = io.Copy(io.Discard, io.LimitReader(answer.Body, longestAnswer)) // keeps the connection for the next one
	return verdictOn(answer.StatusCode)
}

func sealMessage(message message, reader recipient) ([]byte, error) {
	text, err := json.Marshal(message)
	if err != nil {
		return nil, err
	}
	once, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	salt := make([]byte, saltLength)
	_, _ = rand.Read(salt) // never fails: crypto/rand ends the process instead
	return seal(text, reader, once, salt)
}

// prove says who is sending, to this one service only (RFC 8292).
func (sender *Sender) prove(endpoint *url.URL) (string, error) {
	token, err := jwt.NewWithClaims(jwt.SigningMethodES256, jwt.MapClaims{
		"aud": endpoint.Scheme + "://" + endpoint.Host, "exp": time.Now().Add(proofLifetime).Unix(), "sub": sender.origin,
	}).SignedString(sender.key)
	if err != nil {
		return "", err
	}
	return "vapid t=" + token + ", k=" + sender.publicKey, nil
}

// withoutEndpoint leaves out the address, which is a secret and which Go puts
// into every error about a request.
func withoutEndpoint(err error) error {
	var about *url.Error
	if errors.As(err, &about) {
		return fmt.Errorf("the push service cannot be reached: %w", about.Err)
	}
	return err
}

func verdictOn(status int) error {
	switch {
	case status >= http.StatusOK && status < http.StatusMultipleChoices:
		return nil
	case status == http.StatusNotFound || status == http.StatusGone:
		return notice.ErrNoDevice
	case status == http.StatusTooManyRequests || status >= http.StatusInternalServerError:
		return fmt.Errorf("the push service asks to try again: status %d", status)
	default:
		return fmt.Errorf("%w: status %d", application.ErrPushRefused, status)
	}
}
