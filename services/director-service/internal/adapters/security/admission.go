// Package security signs the tokens that let a guest into the realtime service.
package security

import (
	"crypto/ed25519"
	"crypto/x509"
	"encoding/pem"
	"errors"

	"github.com/golang-jwt/jwt/v5"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

// AdmissionSigner puts a key identifier in every token, so the realtime service
// can accept the old and the new key while keys are being replaced.
type AdmissionSigner struct {
	keyID      string
	privateKey ed25519.PrivateKey
}

func NewAdmissionSigner(keyID, privateKeyPEM string) (AdmissionSigner, error) {
	block, _ := pem.Decode([]byte(privateKeyPEM))
	if block == nil {
		return AdmissionSigner{}, errors.New("the admission key is not PEM")
	}
	parsed, err := x509.ParsePKCS8PrivateKey(block.Bytes)
	if err != nil {
		return AdmissionSigner{}, err
	}
	privateKey, isEd25519 := parsed.(ed25519.PrivateKey)
	if !isEd25519 || keyID == "" {
		return AdmissionSigner{}, errors.New("the admission key must be an Ed25519 key with an identifier")
	}
	return AdmissionSigner{keyID: keyID, privateKey: privateKey}, nil
}

type claims struct {
	contracts.AdmissionClaims
}

func (claims claims) GetExpirationTime() (*jwt.NumericDate, error) { return nil, nil }
func (claims claims) GetIssuedAt() (*jwt.NumericDate, error)       { return nil, nil }
func (claims claims) GetNotBefore() (*jwt.NumericDate, error)      { return nil, nil }
func (claims claims) GetIssuer() (string, error)                   { return "", nil }
func (claims claims) GetSubject() (string, error)                  { return claims.GuestID, nil }
func (claims claims) GetAudience() (jwt.ClaimStrings, error) {
	return jwt.ClaimStrings{claims.Audience}, nil
}

func (signer AdmissionSigner) Sign(admission application.Admission) (string, error) {
	token := jwt.NewWithClaims(jwt.SigningMethodEdDSA, claims{contracts.AdmissionClaims{
		Audience: contracts.AdmissionAudience, GuestID: admission.GuestID,
		IssuedAt: admission.IssuedAt.Unix(), ExpiresAt: admission.ExpiresAt.Unix(),
		ShowID: admission.ShowID, DisplayName: admission.DisplayName, AreaID: admission.AreaID, CanChat: admission.CanChat,
		IsCompanion: admission.IsCompanion,
	}})
	token.Header["kid"] = signer.keyID
	return token.SignedString(signer.privateKey)
}
