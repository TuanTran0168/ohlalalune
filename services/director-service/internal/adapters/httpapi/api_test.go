package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"gopkg.in/yaml.v3"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func TestRoutesAndContractNameTheSameOperations(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/openapi.yaml")
	if err != nil {
		t.Fatal(err)
	}
	var contract struct {
		Paths map[string]map[string]yaml.Node `yaml:"paths"`
	}
	if err := yaml.Unmarshal(body, &contract); err != nil {
		t.Fatal(err)
	}
	var promised, served []string
	for path, operations := range contract.Paths {
		for method := range operations {
			promised = append(promised, strings.ToUpper(method)+" "+path)
		}
	}
	for _, route := range routes {
		served = append(served, route.method+" "+route.path)
	}
	slices.Sort(promised)
	slices.Sort(served)
	if !slices.Equal(promised, served) {
		t.Errorf("\npromised %v\nserved   %v", promised, served)
	}
}

type fixedClock struct{ now time.Time }

func (clock fixedClock) Now() time.Time { return clock.now }

type showReader struct{ timeline show.Timeline }

func (reader showReader) Find(_ context.Context, showID string) (show.Timeline, error) {
	if showID == "broken" {
		return show.Timeline{}, errors.New("password=secret in a driver message")
	}
	if showID != reader.timeline.ShowID {
		return show.Timeline{}, application.ErrShowNotFound
	}
	return reader.timeline, nil
}
func (reader showReader) ListScheduled(context.Context) ([]show.Timeline, error) {
	return []show.Timeline{reader.timeline}, nil
}

type noGuests struct{ application.GuestStore }

func (noGuests) FindByTokenHash(context.Context, []byte) (guest.Guest, error) {
	return guest.Guest{}, application.ErrGuestUnknown
}
func (noGuests) Insert(context.Context, guest.Guest, []byte, time.Time) error { return nil }

type fakeWork struct{ application.UnitOfWork }

func (fakeWork) Direct() application.Stores {
	return application.Stores{Guests: noGuests{}, Tables: oneTable{}}
}

type oneTable struct{ application.TableStore }

func (oneTable) FindByInviteCode(_ context.Context, inviteCode string) (seating.Table, error) {
	if inviteCode != "code" {
		return seating.Table{}, application.ErrTableNotFound
	}
	return seating.Table{ID: "table", ShowID: "show"}, nil
}

type fakeIdentifiers struct {
	application.IdentifierGenerator
}

func (fakeIdentifiers) NewID() string     { return "guest" }
func (fakeIdentifiers) NewSecret() string { return "secret" }

type allowAll struct{}

func (allowAll) Allow(context.Context, application.RateLimit, string) bool { return true }

func newTestHandler(isSecure bool) http.Handler {
	startsAt := time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)
	segments := []show.Segment{{ID: "s1", Kind: show.SegmentSong, Duration: time.Minute, PerformanceID: "p"}}
	reader := showReader{show.Timeline{
		ShowID: "show", Revision: 1, Title: "Đêm trên bến trăng, cùng những người bạn ở xa và một ly trà nóng", Status: show.StatusScheduled, Mode: show.ModeOnce,
		SceneryKeys: []string{"velvet_room"}, DoorsOpenAt: startsAt, StartsAt: startsAt, Segments: segments,
	}}
	clock := fixedClock{startsAt}
	return NewHandler(UseCases{
		Shows:       application.ShowQueries{Shows: reader, Clock: clock},
		Sessions:    application.GuestSessions{Work: fakeWork{}, Identifiers: fakeIdentifiers{}, Clock: clock, Limiter: allowAll{}},
		Tables:      application.Tables{Work: fakeWork{}, Limiter: allowAll{}},
		Eligibility: guest.NobodyTalks{}, Clock: clock,
	}, Settings{IsSecure: isSecure, ReadConcurrency: 4, WriteConcurrency: 4, EntranceConcurrency: 4},
		slog.New(slog.NewTextHandler(io.Discard, nil)), NewMetrics(prometheus.NewRegistry()))
}

func call(t *testing.T, handler http.Handler, method, path, body string, headers map[string]string) (*httptest.ResponseRecorder, string) {
	request := httptest.NewRequestWithContext(t.Context(), method, path, strings.NewReader(body))
	for name, value := range headers {
		request.Header.Set(name, value)
	}
	recorder := httptest.NewRecorder()
	handler.ServeHTTP(recorder, request)
	var problem struct {
		Code string `json:"code"`
	}
	_ = json.Unmarshal(recorder.Body.Bytes(), &problem)
	return recorder, problem.Code
}

func TestAnswers(t *testing.T) {
	handler := newTestHandler(false)
	for name, testCase := range map[string]struct {
		method, path, body string
		headers            map[string]string
		status             int
		code               string
	}{
		"shows":                {"GET", "/api/v1/shows", "", nil, 200, ""},
		"stage":                {"GET", "/api/v1/shows/show/stage", "", nil, 200, ""},
		"unknown show":         {"GET", "/api/v1/shows/other/stage", "", nil, 404, "show_not_found"},
		"invited friend":       {"GET", "/api/v1/table-invitations/code", "", nil, 200, ""},
		"wrong invitation":     {"GET", "/api/v1/table-invitations/other", "", nil, 404, "table_not_found"},
		"internal failure":     {"GET", "/api/v1/shows/broken/stage", "", nil, 500, "internal"},
		"no session":           {"POST", "/api/v1/shows/show/tables", `{"position":"middle"}`, nil, 401, "no_session"},
		"unknown field":        {"POST", "/api/v1/guest-sessions", `{"displayName":"a","isAdmin":true}`, nil, 400, "invalid_body"},
		"body too large":       {"POST", "/api/v1/guest-sessions", `{"displayName":"` + strings.Repeat("a", maximumBodyBytes) + `"}`, nil, 400, "invalid_body"},
		"bad name":             {"POST", "/api/v1/guest-sessions", `{"displayName":"   "}`, nil, 400, "invalid_display_name"},
		"from another website": {"POST", "/api/v1/guest-sessions", `{"displayName":"a"}`, map[string]string{"Sec-Fetch-Site": "cross-site"}, 403, ""},
		"nothing here":         {"GET", "/api/v2/shows", "", nil, 404, "not_found"},
	} {
		t.Run(name, func(t *testing.T) {
			response, code := call(t, handler, testCase.method, testCase.path, testCase.body, testCase.headers)
			if response.Code != testCase.status || code != testCase.code {
				t.Errorf("%d %q: %s", response.Code, code, response.Body)
			}
			if strings.Contains(response.Body.String(), "password") {
				t.Error("an internal message reached the guest")
			}
		})
	}
}

func TestSessionCookieIsProtected(t *testing.T) {
	response, _ := call(t, newTestHandler(true), "POST", "/api/v1/guest-sessions", `{"displayName":"Trăng"}`, nil)
	cookie := response.Header().Get("Set-Cookie")
	for _, expected := range []string{"__Host-ohlalalune_guest=secret", "HttpOnly", "Secure", "SameSite=Lax", "Path=/"} {
		if !strings.Contains(cookie, expected) {
			t.Errorf("%q lacks %q", cookie, expected)
		}
	}
	if strings.Contains(response.Body.String(), "secret") {
		t.Error("the secret belongs in the cookie only")
	}
}

func TestCalendarFollowsTheStandard(t *testing.T) {
	response, _ := call(t, newTestHandler(false), "GET", "/api/v1/shows/show/calendar.ics", "", nil)
	file := response.Body.String()
	for _, line := range strings.Split(strings.TrimSuffix(file, "\r\n"), "\r\n") {
		if len(line) > 75 {
			t.Errorf("a line of %d bytes: %q", len(line), line)
		}
	}
	unfolded := strings.ReplaceAll(file, "\r\n ", "")
	for _, expected := range []string{"DTSTART:20270116T133000Z", "DTEND:20270116T133100Z", `SUMMARY:Đêm trên bến trăng\, cùng những người bạn ở xa và một ly trà nóng`} {
		if !strings.Contains(unfolded, expected) {
			t.Errorf("missing %q in %s", expected, unfolded)
		}
	}
}
