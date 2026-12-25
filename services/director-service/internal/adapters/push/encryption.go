package push

import (
	"crypto/aes"
	"crypto/cipher"
	"crypto/ecdh"
	"crypto/hkdf"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"slices"
)

// Sizes and labels of RFC 8291, which builds on RFC 8188.
const (
	saltLength   = 16
	keyLength    = 16
	nonceLength  = 12
	secretLength = 32
	recordSize   = 4096
	// longestText leaves room in the record for its end mark and its proof.
	longestText = recordSize - lastRecord - 16
	lastRecord  = 1

	labelOfSecret = "WebPush: info\x00"
	labelOfKey    = "Content-Encoding: aes128gcm\x00"
	labelOfNonce  = "Content-Encoding: nonce\x00"
)

// endOfText marks the last record. There is never more than one.
var endOfText = []byte{2}

// recipient is the browser that has to be able to read the text.
type recipient struct {
	publicKey *ecdh.PublicKey
	secret    []byte
}

// seal encrypts for one browser. The key and the salt are used once: with the
// same two again, two texts could be compared.
func seal(text []byte, reader recipient, once *ecdh.PrivateKey, salt []byte) ([]byte, error) {
	if len(text) > longestText {
		return nil, errors.New("the text is too long to be pushed")
	}
	shared, err := once.ECDH(reader.publicKey)
	if err != nil {
		return nil, err
	}
	sender := once.PublicKey().Bytes()
	about := slices.Concat([]byte(labelOfSecret), reader.publicKey.Bytes(), sender)
	material, err := hkdf.Key(sha256.New, shared, reader.secret, string(about), secretLength)
	if err != nil {
		return nil, err
	}
	key, keyProblem := hkdf.Key(sha256.New, material, salt, labelOfKey, keyLength)
	nonce, nonceProblem := hkdf.Key(sha256.New, material, salt, labelOfNonce, nonceLength)
	if err := errors.Join(keyProblem, nonceProblem); err != nil {
		return nil, err
	}
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	sealer, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	header := binary.BigEndian.AppendUint32(slices.Clone(salt), recordSize)
	header = append(header, byte(len(sender)))
	header = append(header, sender...)
	return sealer.Seal(header, nonce, slices.Concat(text, endOfText), nil), nil
}
