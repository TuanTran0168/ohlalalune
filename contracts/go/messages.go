package contracts

import (
	"encoding/json"
	"errors"
	"fmt"
)

const SchemaVersion = 1

const (
	TopicShowTimeline         = "ohlalalune.show.timeline.v1"
	TopicTableState           = "ohlalalune.table.state.v1"
	TopicModerationState      = "ohlalalune.moderation.state.v1"
	TopicChatMessage          = "ohlalalune.chat.message.v1"
	TopicAttendanceRecorded   = "ohlalalune.attendance.recorded.v1"
	TopicAttendanceDeadLetter = "ohlalalune.attendance.dead-letter.v1"
	TopicRoomMoment           = "ohlalalune.room.moment.v1"
	TopicRoomMomentDeadLetter = "ohlalalune.room.moment.dead-letter.v1"
	TopicWalletCommand        = "ohlalalune.wallet.command.v1"
	TopicWalletEvent          = "ohlalalune.wallet.event.v1"
	TopicWalletDeadLetter     = "ohlalalune.wallet.dead-letter.v1"
	TopicPaymentCommand       = "ohlalalune.payment.command.v1"
	TopicPaymentEvent         = "ohlalalune.payment.event.v1"
	TopicPaymentDeadLetter    = "ohlalalune.payment.dead-letter.v1"
	TopicMediaCommand         = "ohlalalune.media.command.v1"
	TopicMediaEvent           = "ohlalalune.media.event.v1"
	TopicMediaDeadLetter      = "ohlalalune.media.dead-letter.v1"
)

// MaximumAttendanceGuests is the largest batch attendance-recorded.v1 allows.
const MaximumAttendanceGuests = 500

// Message is the envelope around everything that travels through Kafka.
type Message[Data any] struct {
	MessageID              string `json:"messageId"`
	SchemaVersion          int    `json:"schemaVersion"`
	OccurredAtMilliseconds int64  `json:"occurredAtMilliseconds"`
	Data                   Data   `json:"data"`
}

var ErrUnsupportedMessage = errors.New("unsupported message")

// DecodeMessage tolerates unknown fields, so an older reader survives a newer
// writer, and refuses a message it cannot be expected to understand.
func DecodeMessage[Data any](body []byte) (Message[Data], error) {
	var message Message[Data]
	if err := json.Unmarshal(body, &message); err != nil {
		return message, fmt.Errorf("%w: %v", ErrUnsupportedMessage, err)
	}
	if message.SchemaVersion != SchemaVersion {
		return message, fmt.Errorf("%w: schema version %d", ErrUnsupportedMessage, message.SchemaVersion)
	}
	if message.MessageID == "" {
		return message, fmt.Errorf("%w: messageId is missing", ErrUnsupportedMessage)
	}
	return message, nil
}

type TableState struct {
	ShowID      string `json:"showId"`
	TableID     string `json:"tableId"`
	Revision    int64  `json:"revision"`
	TableNumber int    `json:"tableNumber"`
	Position    string `json:"position"`
	AreaID      string `json:"areaId"`
	Seats       []Seat `json:"seats"`
}

type Seat struct {
	ChairNumber int    `json:"chairNumber"`
	GuestID     string `json:"guestId"`
	DisplayName string `json:"displayName"`
}

type ModerationState struct {
	GuestID                string   `json:"guestId"`
	Revision               int64    `json:"revision"`
	MutedUntilMilliseconds int64    `json:"mutedUntilMilliseconds"`
	BlockedGuestIDs        []string `json:"blockedGuestIds"`
}

type ChatPosted struct {
	ShowID    string    `json:"showId"`
	ChannelID string    `json:"channelId"`
	Entry     ChatEntry `json:"entry"`
}

type ChatEntry struct {
	ChatMessageID      string `json:"chatMessageId"`
	Scope              string `json:"scope"`
	GuestID            string `json:"guestId"`
	DisplayName        string `json:"displayName"`
	Text               string `json:"text"`
	SentAtMilliseconds int64  `json:"sentAtMilliseconds"`
	// IsCompanion marks what a simulated guest said.
	IsCompanion bool `json:"isCompanion,omitempty"`
}

type AttendanceRecorded struct {
	ShowID        string   `json:"showId"`
	SegmentID     string   `json:"segmentId"`
	PerformanceID string   `json:"performanceId"`
	GuestIDs      []string `json:"guestIds"`
}

const (
	WalletCharge = "charge"
	WalletRefund = "refund"
	WalletGift   = "gift"

	WalletApplied  = "applied"
	WalletDeclined = "declined"
)

// MaximumWalletPoints is the most one wallet-command.v1 may move.
const MaximumWalletPoints = 1_000_000

type WalletCommand struct {
	WalletMovement
	ExpiresAtMilliseconds int64 `json:"expiresAtMilliseconds,omitempty"`
}

// WalletMovement is what a command and its answer have in common.
type WalletMovement struct {
	CommandID   string `json:"commandId"`
	GuestID     string `json:"guestId"`
	Kind        string `json:"kind"`
	Points      int64  `json:"points"`
	ReferenceID string `json:"referenceId"`
}

type WalletEvent struct {
	WalletMovement
	Outcome        string `json:"outcome"`
	DeclineReason  string `json:"declineReason,omitempty"`
	Balance        int64  `json:"balance"`
	WalletRevision int64  `json:"walletRevision"`
}

const (
	PaymentOpen   = "open"
	PaymentCancel = "cancel"
	PaymentRefund = "refund"
)

// PaymentCommand names only the payment when it is a cancel or a refund.
type PaymentCommand struct {
	PaymentID             string `json:"paymentId"`
	Kind                  string `json:"kind"`
	Amount                int64  `json:"amount,omitempty"`
	Currency              string `json:"currency,omitempty"`
	Description           string `json:"description,omitempty"`
	ReturnPath            string `json:"returnPath,omitempty"`
	ExpiresAtMilliseconds int64  `json:"expiresAtMilliseconds,omitempty"`
}

const (
	PaymentIsOpen       = "open"
	PaymentIsPaid       = "paid"
	PaymentIsClosed     = "closed"
	PaymentIsRefunded   = "refunded"
	PaymentRefundFailed = "refund_failed"

	PaymentTooLate   = "too_late"
	PaymentCancelled = "cancelled"
	PaymentRefused   = "refused"
)

type PaymentEvent struct {
	PaymentID   string `json:"paymentId"`
	Status      string `json:"status"`
	Amount      int64  `json:"amount"`
	Currency    string `json:"currency"`
	PayURL      string `json:"payUrl,omitempty"`
	CloseReason string `json:"closeReason,omitempty"`
}

const (
	MediaReady  = "ready"
	MediaFailed = "failed"
)

// RoomMoment is what the whole room did during a few seconds.
type RoomMoment struct {
	ShowID         string    `json:"showId"`
	AtMilliseconds int64     `json:"atMilliseconds"`
	PerformanceID  string    `json:"performanceId,omitempty"` // empty between the songs
	Pulse          RoomPulse `json:"pulse"`
}

type RoomPulse struct {
	AudienceCount *int64 `json:"audienceCount,omitempty"`
	// CompanionCount is how many of the audience are simulated.
	CompanionCount int64                   `json:"companionCount,omitempty"`
	Gestures       map[string]GestureLevel `json:"gestures"`
}

type GestureLevel struct {
	Rate  *float64 `json:"rate,omitempty"`
	Share *float64 `json:"share,omitempty"`
	Burst *int64   `json:"burst,omitempty"`
}

type MediaCommand struct {
	RecordingID           string `json:"recordingId"`
	OriginalKey           string `json:"originalKey"`
	ExpiresAtMilliseconds int64  `json:"expiresAtMilliseconds"`
}

type MediaEvent struct {
	RecordingID string `json:"recordingId"`
	// ExpiresAtMilliseconds is copied from the command that is answered.
	ExpiresAtMilliseconds int64  `json:"expiresAtMilliseconds"`
	Outcome               string `json:"outcome"`
	FailureReason         string `json:"failureReason,omitempty"`
	Kind                  string `json:"kind,omitempty"`
	DurationMilliseconds  int64  `json:"durationMilliseconds,omitempty"`
	SizeBytes             int64  `json:"sizeBytes,omitempty"`
	PlayableKey           string `json:"playableKey,omitempty"`
	VoiceTrackKey         string `json:"voiceTrackKey,omitempty"`
}
