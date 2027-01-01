// Package application holds the use cases of the Director and the ports they
// need. It knows the domain, and nothing about HTTP, SQL, Kafka or Redis.
package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/songrequest"
)

var (
	ErrShowNotFound     = errors.New("the show does not exist")
	ErrTableNotFound    = errors.New("the table does not exist")
	ErrGuestUnknown     = errors.New("the guest is not known")
	ErrNotSeated        = errors.New("the guest has no seat at this table")
	ErrMessageNotFound  = errors.New("the message is no longer available")
	ErrRevisionConflict = errors.New("somebody else changed this first")
	ErrShowOver         = errors.New("the show is over")
	ErrDoorsClosed      = errors.New("the doors are not open yet")
	ErrMayNotTalk       = errors.New("this guest may not talk")
	ErrRateLimited      = errors.New("too many attempts, please wait a moment")
	ErrVoiceUnavailable = errors.New("voice is not available")
)

type Clock interface{ Now() time.Time }

type IdentifierGenerator interface {
	NewID() string
	// NewSecret returns 256 random bits as text.
	NewSecret() string
	NewInviteCode() string
	// NewVoucherCode is short enough to be read out and typed.
	NewVoucherCode() string
	// NewMailCode is six digits, for somebody who types it on a phone.
	NewMailCode() string
}

// Stores is every piece of state a use case may touch. Inside UnitOfWork.Run
// they share one transaction, so a change and its announcement happen together
// or not at all.
type Stores struct {
	Shows        ShowStore
	Tables       TableStore
	Guests       GuestStore
	SongRequests SongRequestStore
	Moderation   ModerationStore
	Announcer    Announcer
	Tickets      TicketStore
	Points       PointStore
	Wallet       WalletCommander
	Staff        StaffStore
	Recordings   RecordingStore
	Drafts       DraftStore
	Preparations PreparationCommander
	Moments      MomentStore
	Rooms        RoomStore
	Notices      NoticeStore
	Mailboxes    MailboxStore
	Devices      DeviceStore
	Favourites   FavouriteStore
	Songs        SongIndex
	Seasons      SeasonStore
	Themes       ThemeStore
	GuestSongs   GuestSongStore
}

type UnitOfWork interface {
	Run(ctx context.Context, work func(ctx context.Context, stores Stores) error) error
	// Read gives stores outside any transaction.
	Direct() Stores
}

type ShowEventKind string

const (
	EventImported      ShowEventKind = "imported"
	EventSegmentSkip   ShowEventKind = "segment_skipped"
	EventRequestChosen ShowEventKind = "request_chosen"
	EventEncoreAdded   ShowEventKind = "encore_added"
	EventRoomChanged   ShowEventKind = "room_changed"
	// EventGuestSongs is not kept: a room is open for months, and every event
	// remembers a whole timeline.
	EventGuestSongs ShowEventKind = "guest_songs"
	EventFinished   ShowEventKind = "finished"
	EventCancelled  ShowEventKind = "cancelled"
)

type RequestableSong struct {
	PerformanceID string
	Performance   show.Performance
}

type ShowStore interface {
	Insert(ctx context.Context, evening programme.Evening) error
	Find(ctx context.Context, showID string) (show.Timeline, error)
	// Save writes a changed timeline if, and only if, the stored revision is the
	// one before it. Otherwise it returns ErrRevisionConflict.
	Save(ctx context.Context, changed show.Timeline, event ShowEventKind) error
	// ListScheduled returns the shows that start after the named one, or from the
	// first one on when the name is empty, and whether there are more.
	ListScheduled(ctx context.Context, afterShowID string) (page ShowPage, err error)
	// RefreshScheduled is the same page for a caller that has read it before. Only
	// timelines with another revision are sent again: together they are large.
	RefreshScheduled(ctx context.Context, afterShowID string, known []show.Timeline) (page ShowPage, err error)
	// ListConducted returns the shows that need a conductor: evenings that start
	// before the first moment, and whatever ended before the second. In between
	// there is nothing to decide.
	ListConducted(ctx context.Context, startingBefore, endedBefore time.Time) ([]ConductedShow, error)
	ListRequestable(ctx context.Context, showID string) ([]RequestableSong, error)
	// FindEncore returns show.ErrNoEncore when none was prepared.
	FindEncore(ctx context.Context, showID string) (show.Encore, error)
	MarkRetired(ctx context.Context, showID string) error
	Count(ctx context.Context) (int, error)
}

type TableStore interface {
	// Create gives the table the next free number of its show.
	Create(ctx context.Context, table seating.Table) (seating.Table, error)
	Find(ctx context.Context, tableID string) (seating.Table, error)
	FindByInviteCode(ctx context.Context, inviteCode string) (seating.Table, error)
	// SeatedAt returns the table of a guest in a show, or "".
	SeatedAt(ctx context.Context, showID, guestID string) (tableID string, err error)
	// Lock holds the tables until the transaction ends, always in the same order.
	Lock(ctx context.Context, tableIDs ...string) error
	// AddSeat returns seating.ErrChairTaken when somebody was faster.
	AddSeat(ctx context.Context, table seating.Table, chairNumber int, guestID string) error
	RemoveSeat(ctx context.Context, tableID, guestID string) error
	// Touch raises the revision and returns the table as it is now.
	Touch(ctx context.Context, tableID string) (seating.Table, error)
	ListIDs(ctx context.Context, showID string) ([]string, error)
	ListSeatedTables(ctx context.Context, guestID string) ([]string, error)
	ListAbandonedSeats(ctx context.Context, lastSeenBefore time.Time) ([]AbandonedSeat, error)
	// ListEmpty returns tables of always-open rooms where nobody sits any more.
	ListEmpty(ctx context.Context, unchangedSince time.Time) ([]EmptyTable, error)
	// DeleteEmpty leaves a table alone when somebody sat down in the meantime.
	DeleteEmpty(ctx context.Context, tableID string) (isDeleted bool, err error)
}

type AbandonedSeat struct{ TableID, GuestID string }

type EmptyTable struct{ ShowID, TableID string }

type GuestStore interface {
	Insert(ctx context.Context, guest guest.Guest, tokenHash []byte, now time.Time) error
	FindByTokenHash(ctx context.Context, tokenHash []byte) (guest.Guest, error)
	Update(ctx context.Context, guest guest.Guest, now time.Time) error
	MarkSeen(ctx context.Context, guestID string, now time.Time) error
	// Lock serialises everything one guest does at the same moment.
	Lock(ctx context.Context, guestID string) error
	// Forget keeps guests who ordered a ticket since then: buying counts as being here.
	Forget(ctx context.Context, lastSeenBefore time.Time) (int64, error)
}

type SongRequest struct {
	ShowID        string
	GuestID       string
	PerformanceID string
	DedicationKey string
}

type SongRequestStore interface {
	Put(ctx context.Context, request SongRequest, now time.Time) error
	Find(ctx context.Context, showID, guestID string) (SongRequest, bool, error)
	Withdraw(ctx context.Context, showID, guestID string) error
	Tally(ctx context.Context, showID string) ([]songrequest.Tally, error)
}

type Report struct {
	ReporterID string
	Reason     string
	Message    ReportedMessage
}

type ReportedMessage struct {
	MessageID string
	ShowID    string
	AuthorID  string
	Text      string
}

type ReportSummary struct {
	Report
	CreatedAt time.Time
}

type ModerationStore interface {
	// Load returns an empty state for a guest nobody ever moderated.
	Load(ctx context.Context, guestID string) (moderation.State, error)
	SaveMute(ctx context.Context, guestID string, until time.Time, reason string) error
	// RaiseRevision marks that something about the guest changed.
	RaiseRevision(ctx context.Context, guestID string) (revision int64, err error)
	SetBlocked(ctx context.Context, guestID, otherID string, isBlocked bool) error
	InsertReport(ctx context.Context, report Report, now time.Time) error
	CountRecentReporters(ctx context.Context, authorID string, since time.Time) (int, error)
	ListReports(ctx context.Context, showID string) ([]ReportSummary, error)
	// BlockedPairs returns the pairs among the given guests who must not hear each other.
	BlockedPairs(ctx context.Context, guestIDs []string) ([][2]string, error)
}

// Announcer publishes the new state of something to the realtime service. It is
// part of the transaction: nothing is announced when the change is rolled back.
type Announcer interface {
	ShowChanged(ctx context.Context, timeline show.Timeline) error
	ShowRetired(ctx context.Context, showID string) error
	TableChanged(ctx context.Context, table seating.Table) error
	TableRetired(ctx context.Context, showID, tableID string) error
	ModerationChanged(ctx context.Context, state moderation.State) error
}

type ShowPage struct {
	Shows   []show.Timeline
	HasMore bool
}

// ShowReader serves the pages every guest opens. It may be a second out of date.
type ShowReader interface {
	Find(ctx context.Context, showID string) (show.Timeline, error)
	ListScheduled(ctx context.Context, afterShowID string) (page ShowPage, err error)
}

// RevisionReader is for a browser that has heard of a change before the reader
// has: the answer is as new as the revision the browser knows of.
type RevisionReader interface {
	ShowReader
	FindSince(ctx context.Context, showID string, revision int64) (show.Timeline, error)
}

type RateLimit struct {
	Action string
	Count  int
	Per    time.Duration
	// RefusesWhenUnsure is for limits that protect something: they say no when
	// the counter all instances share cannot be reached.
	RefusesWhenUnsure bool
}

type RateLimiter interface {
	Allow(ctx context.Context, limit RateLimit, subject string) bool
}

// AreaAllocator finds a part of the room with space for one more person.
type AreaAllocator interface {
	Assign(ctx context.Context, showID, guestID string) (areaID string)
}

type Admission struct {
	ShowID      string
	GuestID     string
	DisplayName string
	AreaID      string
	CanChat     bool
	// IsCompanion marks a simulated guest.
	IsCompanion bool
	IssuedAt    time.Time
	ExpiresAt   time.Time
}

type AdmissionSigner interface {
	Sign(admission Admission) (string, error)
}

type ChatArchive interface {
	Find(ctx context.Context, messageID string) (ReportedMessage, error)
}

type VoiceAccess struct {
	URL       string
	Token     string
	ExpiresAt time.Time
}

type VoiceRoom struct {
	TableID  string
	GuestIDs []string
}

type VoiceServer interface {
	IssueAccess(tableID string, guest guest.Guest, now time.Time) (VoiceAccess, error)
	ListRooms(ctx context.Context) ([]VoiceRoom, error)
	Remove(ctx context.Context, tableID, guestID string) error
	// Separate stops two people at one table from hearing each other.
	Separate(ctx context.Context, tableID string, pair [2]string) error
}
