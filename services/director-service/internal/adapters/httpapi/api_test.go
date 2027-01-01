package httpapi

import (
	"bytes"
	"context"
	"crypto/sha256"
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
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/ticketing"
)

func TestAStrangerHasNothingInsteadOfAnError(t *testing.T) {
	handler := newTestHandler(false)
	for path, expected := range map[string]string{
		"/api/v1/tickets":     `{"shows":[]}`,
		"/api/v1/notices":     `{"notices":[]}`,
		"/api/v1/show-wishes": `{"wishes":[]}`,
		"/api/v1/mailbox":     `{"isOffered":false,"isConfirmed":false}`,
	} {
		if answer, _ := call(t, handler, http.MethodGet, path, "", nil); answer.Code != http.StatusOK || strings.TrimSpace(answer.Body.String()) != expected {
			t.Errorf("%s: %d %s", path, answer.Code, answer.Body)
		}
	}
}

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
		delete(operations, "parameters") // belongs to all operations of the path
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
func (reader showReader) FindSince(ctx context.Context, showID string, _ int64) (show.Timeline, error) {
	return reader.Find(ctx, showID)
}
func (reader showReader) ListScheduled(context.Context, string) (application.ShowPage, error) {
	return application.ShowPage{Shows: []show.Timeline{reader.timeline}}, nil
}

type noSales struct{ application.SaleReader }

func (noSales) FindSale(context.Context, string) (ticketing.Sale, error) {
	return ticketing.Sale{}, ticketing.ErrNoSale
}
func (noSales) ListSales(context.Context) (map[string]ticketing.Sale, error) {
	return map[string]ticketing.Sale{}, nil
}

type everythingOnSale struct{ noSales }

func (everythingOnSale) FindSale(context.Context, string) (ticketing.Sale, error) {
	return ticketing.Sale{}, nil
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

func newTestHandler(isSecure bool) http.Handler { return newTestHandlerWith(isSecure, noSales{}) }

func newTestHandlerWith(isSecure bool, sales application.SaleReader) http.Handler {
	startsAt := time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)
	segments := []show.Segment{{ID: "s1", Kind: show.SegmentSong, Duration: time.Minute, PerformanceID: "p"}}
	reader := showReader{show.Timeline{
		ShowID: "show", Revision: 1, Title: "Đêm trên bến trăng, cùng những người bạn ở xa và một ly trà nóng", Status: show.StatusScheduled, Mode: show.ModeOnce,
		SceneryKeys: []string{"velvet_room"}, DoorsOpenAt: startsAt, StartsAt: startsAt, Segments: segments,
		Performances: map[string]show.Performance{"p": {Title: "Bến trăng", Artist: "Ban nhạc nhà"}},
	}}
	clock := fixedClock{startsAt}
	return NewHandler(UseCases{
		Shows:       application.ShowQueries{Shows: reader, Sales: sales, Door: application.Door{Sales: sales}, Clock: clock},
		Sessions:    application.GuestSessions{Work: fakeWork{}, Identifiers: fakeIdentifiers{}, Clock: clock, Limiter: allowAll{}},
		Tables:      application.Tables{Work: fakeWork{}, Limiter: allowAll{}},
		Eligibility: guest.NobodyTalks{}, Clock: clock,
	}, Settings{IsSecure: isSecure, ReadConcurrency: 4, WriteConcurrency: 4, EntranceConcurrency: 4, StaffConcurrency: 4, MailConcurrency: 4, LinkConcurrency: 4},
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
		"one show":             {"GET", "/api/v1/shows/show", "", nil, 200, ""},
		"one unknown show":     {"GET", "/api/v1/shows/other", "", nil, 404, "show_not_found"},
		"stage":                {"GET", "/api/v1/shows/show/stage", "", nil, 200, ""},
		"set list":             {"GET", "/api/v1/shows/show/set-list?revision=1", "", nil, 200, ""},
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

func TestTheSetListTellsWhatIsSungAndWhen(t *testing.T) {
	response, _ := call(t, newTestHandler(false), "GET", "/api/v1/shows/show/set-list", "", nil)
	expected := `{"songs":[{"performanceId":"p","title":"Bến trăng","artist":"Ban nhạc nhà","startsAtMilliseconds":1800106200000,"endsAtMilliseconds":1800106260000}],"dayParts":[]}`
	if answer := strings.TrimSpace(response.Body.String()); answer != expected {
		t.Errorf("%s", answer)
	}
}

func TestWhatIsSungIsShownToTicketHoldersOnly(t *testing.T) {
	handler := newTestHandlerWith(false, everythingOnSale{})
	for _, page := range []string{"stage", "set-list"} {
		if response, code := call(t, handler, "GET", "/api/v1/shows/show/"+page, "", nil); code != "ticket_required" {
			t.Errorf("%s: %d %s", page, response.Code, response.Body)
		}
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

type staffAccounts struct{ application.StaffStore }

func (staffAccounts) FindBySession(_ context.Context, tokenHash []byte, _ time.Time) (staff.Member, error) {
	digest := sha256.Sum256([]byte("usher"))
	if !bytes.Equal(tokenHash, digest[:]) {
		return staff.Member{}, application.ErrStaffUnknown
	}
	return staff.Member{ID: "id", Username: "lan", Role: staff.RoleUsher}, nil
}

type noStatistics struct{ application.StatisticsReader }

func (noStatistics) ReadShow(context.Context, show.Timeline, application.Period, time.Duration) (application.ShowReport, error) {
	return application.ShowReport{}, nil
}

type staffWork struct{ application.UnitOfWork }

func (staffWork) Direct() application.Stores { return application.Stores{Staff: staffAccounts{}} }

// Walks through the route table itself, so a route added later is checked too.
func TestStaffRoutesAreLocked(t *testing.T) {
	clock := fixedClock{time.Now()}
	handler := NewHandler(UseCases{
		Clock: clock, StaffSessions: application.StaffSessions{Work: staffWork{}, Clock: clock},
		Statistics: application.Statistics{Reader: noStatistics{}, Shows: showReader{}, Clock: clock},
	},
		Settings{StaffConcurrency: 1}, slog.New(slog.NewTextHandler(io.Discard, nil)), NewMetrics(prometheus.NewRegistry()))
	forUshers := []string{"GET /api/v1/staff/session", "GET /api/v1/staff/shows", "GET /api/v1/staff/actions",
		"GET /api/v1/staff/statistics", "GET /api/v1/staff/shows/{showId}/statistics", "GET /api/v1/staff/shows/{showId}/memory"}
	checked := 0
	for _, route := range routes {
		name := route.method + " " + route.path
		if !strings.HasPrefix(route.path, "/api/v1/staff/") || (route.path == "/api/v1/staff/session" && route.method != http.MethodGet) {
			continue
		}
		checked++
		if route.group != groupStaff {
			t.Errorf("%s shares its queue with guests", name)
		}
		if answer, code := call(t, handler, route.method, route.path, "", nil); answer.Code != http.StatusUnauthorized || code != "no_staff_session" {
			t.Errorf("%s without a session: %d %s", name, answer.Code, code)
		}
		if slices.Contains(forUshers, name) {
			continue
		}
		if answer, code := call(t, handler, route.method, route.path, "", map[string]string{"Cookie": staffCookieName + "=usher"}); answer.Code != http.StatusForbidden || code != "not_permitted" {
			t.Errorf("%s as an usher: %d %s", name, answer.Code, code)
		}
	}
	if checked < len(forUshers) {
		t.Error("no staff routes were found")
	}
}
