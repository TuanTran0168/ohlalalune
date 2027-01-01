package httpapi

import (
	"context"
	"net"
	"net/http"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

const (
	cookieName = "ohlalalune_guest"
	// secureCookieName uses a prefix with which browsers refuse the cookie when
	// it was not set over HTTPS by this exact host.
	secureCookieName = "__Host-ohlalalune_guest"
	cookieLifetime   = 365 * 24 * time.Hour
)

func (api *API) cookieName() string {
	if api.settings.IsSecure {
		return secureCookieName
	}
	return cookieName
}

func (api *API) sessionSecret(request *http.Request) string {
	cookie, err := request.Cookie(api.cookieName())
	if err != nil {
		return ""
	}
	return cookie.Value
}

// setGuestCookie also starts the lifetime of a cookie anew.
func (api *API) setGuestCookie(response http.ResponseWriter, secret string) {
	http.SetCookie(response, &http.Cookie{
		Name: api.cookieName(), Value: secret, Path: "/", MaxAge: int(cookieLifetime.Seconds()),
		HttpOnly: true, Secure: api.settings.IsSecure, SameSite: http.SameSiteLaxMode,
	})
}

func (api *API) networkAddress(request *http.Request) string {
	if address := request.Header.Get("X-Real-IP"); api.settings.TrustsProxyHeaders && address != "" {
		return address
	}
	host, _, err := net.SplitHostPort(request.RemoteAddr)
	if err != nil {
		return request.RemoteAddr
	}
	return host
}

func (api *API) openGuestSession(response http.ResponseWriter, request *http.Request) error {
	body, err := readJSON[struct {
		DisplayName    string `json:"displayName"`
		InvitationCode string `json:"invitationCode"`
	}](request)
	if err != nil {
		return err
	}
	visitor, secret, err := api.useCases.Sessions.Open(request.Context(), api.sessionSecret(request), body.DisplayName, body.InvitationCode, api.networkAddress(request))
	if err != nil {
		return err
	}
	api.setGuestCookie(response, secret)
	return writeJSON(response, http.StatusOK, struct {
		GuestID     string `json:"guestId"`
		DisplayName string `json:"displayName"`
		CanChat     bool   `json:"canChat"`
	}{visitor.ID, visitor.DisplayName, api.useCases.Eligibility.MayTalk(visitor)})
}

// identify is for pages that ask who is there only when the show has tickets.
func (api *API) identify(request *http.Request) application.Identify {
	return func(ctx context.Context) (string, error) {
		visitor, err := api.useCases.Sessions.Authenticate(ctx, api.sessionSecret(request))
		return visitor.ID, err
	}
}
