package main

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hkdf"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math/big"
	"slices"
	"strings"
	"time"
)

const (
	secretLength    = 16
	saltLength      = 16
	pointLength     = 65
	headerLength    = saltLength + 4 + 1 + pointLength
	endOfLastRecord = 2
	longestProof    = 24 * time.Hour
	halfSignature   = 32
)

type message struct {
	Topic string          `json:"topic"`
	Text  json.RawMessage `json:"text"`
}

// device is one browser: only it can read what is sent to it.
type device struct {
	key      *ecdh.PrivateKey
	secret   []byte
	isGone   bool
	messages []message
}

func newDevice() (*device, error) {
	key, err := ecdh.P256().GenerateKey(rand.Reader)
	if err != nil {
		return nil, err
	}
	secret := make([]byte, secretLength)
	_, _ = rand.Read(secret)
	return &device{key: key, secret: secret, messages: []message{}}, nil
}

func encode(bytes []byte) string { return base64.RawURLEncoding.EncodeToString(bytes) }

func (device *device) publicKey() string { return encode(device.key.PublicKey().Bytes()) }

// keep replaces a message with the same topic, like a phone that is asleep.
func (device *device) keep(received message) {
	device.messages = append(slices.DeleteFunc(device.messages, func(kept message) bool { return kept.Topic == received.Topic }), received)
}

// open is RFC 8291 from the side of the browser.
func (device *device) open(body []byte) (json.RawMessage, error) {
	if len(body) < headerLength {
		return nil, errors.New("too short")
	}
	salt, sender := body[:saltLength], body[headerLength-pointLength:headerLength]
	if recordSize := binary.BigEndian.Uint32(body[saltLength:]); int(recordSize) < len(body)-headerLength {
		return nil, errors.New("more than one record")
	}
	senderKey, err := ecdh.P256().NewPublicKey(sender)
	if err != nil {
		return nil, err
	}
	shared, err := device.key.ECDH(senderKey)
	if err != nil {
		return nil, err
	}
	about := "WebPush: info\x00" + string(device.key.PublicKey().Bytes()) + string(sender)
	material, err := hkdf.Key(sha256.New, shared, device.secret, about, 32)
	if err != nil {
		return nil, err
	}
	key, keyProblem := hkdf.Key(sha256.New, material, salt, "Content-Encoding: aes128gcm\x00", 16)
	nonce, nonceProblem := hkdf.Key(sha256.New, material, salt, "Content-Encoding: nonce\x00", 12)
	if err := errors.Join(keyProblem, nonceProblem); err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	opener, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	text, err := opener.Open(nil, nonce, body[headerLength:], nil)
	if err != nil {
		return nil, err
	}
	text = []byte(strings.TrimRight(string(text), "\x00"))
	if len(text) == 0 || text[len(text)-1] != endOfLastRecord || !json.Valid(text[:len(text)-1]) {
		return nil, errors.New("the text does not end as it should")
	}
	return text[:len(text)-1], nil
}

// checkSender is RFC 8292: whoever sends proves it, and to this service only.
func checkSender(authorization, origin string) error {
	proof, encodedKey, isWhole := strings.Cut(strings.TrimPrefix(authorization, "vapid t="), ", k=")
	parts := strings.Split(proof, ".")
	if !isWhole || len(parts) != 3 {
		return errors.New("nobody says who is sending")
	}
	point, keyProblem := base64.RawURLEncoding.DecodeString(encodedKey)
	claims, claimsProblem := base64.RawURLEncoding.DecodeString(parts[1])
	signature, signatureProblem := base64.RawURLEncoding.DecodeString(parts[2])
	if err := errors.Join(keyProblem, claimsProblem, signatureProblem); err != nil {
		return err
	}
	key, err := ecdsa.ParseUncompressedPublicKey(elliptic.P256(), point)
	if err != nil {
		return err
	}
	digest := sha256.Sum256([]byte(parts[0] + "." + parts[1]))
	if len(signature) != 2*halfSignature ||
		!ecdsa.Verify(key, digest[:], new(big.Int).SetBytes(signature[:halfSignature]), new(big.Int).SetBytes(signature[halfSignature:])) {
		return errors.New("the signature is wrong")
	}
	var said struct {
		Audience string `json:"aud"`
		Subject  string `json:"sub"`
		Expires  int64  `json:"exp"`
	}
	if err := json.Unmarshal(claims, &said); err != nil {
		return err
	}
	left := time.Until(time.Unix(said.Expires, 0))
	if said.Audience != origin || said.Subject == "" || left <= 0 || left > longestProof {
		return fmt.Errorf("the proof is for %q, about %q, for %v", said.Audience, said.Subject, left)
	}
	return nil
}
