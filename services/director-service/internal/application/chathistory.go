package application

import (
	"context"
	"errors"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

var (
	ErrUnknownScope = errors.New("people talk in their area or at their table")

	limitChatHistory = RateLimit{Action: "chat-history", Count: 60, Per: time.Minute}
)

const (
	scopeArea  = "area"
	scopeTable = "table"
	// chatPage is about as many as a guest reads before they ask for more.
	chatPage = 40
)

// SentMessage is something a person said.
type SentMessage struct {
	Offset    int64 // where it is in its partition
	ID        string
	ShowID    string
	ChannelID string
	AuthorID  string
	Text      string
	At        time.Time
}

// KeptMessage has no author when the guest was forgotten.
type KeptMessage struct {
	ID         string
	AuthorID   string
	AuthorName string
	Text       string
	At         time.Time
}

// ChatPage asks for the newest messages, or for those right before one of them.
type ChatPage struct {
	ShowID    string
	ChannelID string
	ReaderID  string
	Before    string
	Most      int
}

type ChatReader interface {
	// ListPage returns the oldest first. It leaves out whom the reader has blocked,
	// and what a guest wrote before they were muted.
	ListPage(ctx context.Context, page ChatPage) ([]KeptMessage, error)
}

// ChatHistory shows what was said while a guest was not there. Everybody only
// reads where they sit.
type ChatHistory struct {
	Work    UnitOfWork
	Shows   ShowReader
	Reader  ChatReader // nil when messages are not kept
	Areas   AreaAllocator
	Door    Door
	Limiter RateLimiter
}

func (history ChatHistory) Read(ctx context.Context, visitor guest.Guest, showID, scope, before string) (messages []KeptMessage, hasEarlier bool, err error) {
	if scope != scopeArea && scope != scopeTable {
		return nil, false, ErrUnknownScope
	}
	if history.Reader == nil {
		return nil, false, nil
	}
	if !history.Limiter.Allow(ctx, limitChatHistory, visitor.ID) {
		return nil, false, ErrRateLimited
	}
	if _, err := history.Shows.Find(ctx, showID); err != nil {
		return nil, false, err
	}
	if err := history.Door.Check(ctx, showID, visitor.ID); err != nil {
		return nil, false, err
	}
	channelID, err := history.channelOf(ctx, visitor, showID, scope)
	if err != nil || channelID == "" {
		return nil, false, err
	}
	// One more than is shown tells whether there are others.
	messages, err = history.Reader.ListPage(ctx, ChatPage{ShowID: showID, ChannelID: channelID, ReaderID: visitor.ID, Before: before, Most: chatPage + 1})
	if len(messages) > chatPage {
		return messages[1:], true, err
	}
	return messages, false, err
}

func (history ChatHistory) channelOf(ctx context.Context, visitor guest.Guest, showID, scope string) (string, error) {
	stores := history.Work.Direct()
	if scope == scopeTable {
		return stores.Tables.SeatedAt(ctx, showID, visitor.ID)
	}
	return areaOf(ctx, stores, history.Areas, showID, visitor.ID)
}

// ChatArchives asks one after the other.
type ChatArchives []ChatArchive

func (archives ChatArchives) Find(ctx context.Context, messageID string) (ReportedMessage, error) {
	for _, archive := range archives {
		message, err := archive.Find(ctx, messageID)
		if !errors.Is(err, ErrMessageNotFound) {
			return message, err
		}
	}
	return ReportedMessage{}, ErrMessageNotFound
}
