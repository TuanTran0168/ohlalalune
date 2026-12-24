// Package recording follows a song from the first uploaded byte to the moment
// it can be played, and until it is gone again.
package recording

import (
	"errors"
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

type Status string

const (
	Uploading  Status = "uploading"
	Processing Status = "processing"
	Ready      Status = "ready"
	Failed     Status = "failed"
	// Removed is hidden from everybody. Its files are deleted next, then it is forgotten.
	Removed Status = "removed"
)

type Kind string

const (
	Audio Kind = "audio"
	Video Kind = "video"
)

type FailureReason string

const (
	Missing  FailureReason = "missing"
	NotMedia FailureReason = "not_media"
	NoSound  FailureReason = "no_sound"
	TooShort FailureReason = "too_short"
	TooLong  FailureReason = "too_long"
	Broken   FailureReason = "broken"
	TimedOut FailureReason = "timed_out"
)

// The same file can do better next time only after these.
var worthRetrying = []FailureReason{Missing, Broken, TimedOut}

const (
	MaximumBytes = 1 << 30
	PartBytes    = 16 << 20
	// UploadLimit is how long a file may take to arrive.
	UploadLimit = 24 * time.Hour
	// ProcessingLimit covers a queue of long films on a small machine.
	ProcessingLimit = 12 * time.Hour
	// AddressLifetime is long enough for a slow connection to send one part. For
	// as long, parts of a removed recording may still arrive.
	AddressLifetime = time.Hour
	// LargestPublished is what twenty minutes weigh at the highest quality.
	LargestPublished = 300 << 20

	longestName = 120
	longestNote = 300
)

var (
	ErrNotFound         = errors.New("the recording does not exist")
	ErrInvalidDetails   = errors.New("a recording needs a title, an artist and a size within the limit")
	ErrRightsMissing    = errors.New("somebody has to confirm the right to use the recording, and say why")
	ErrUploadOver       = errors.New("this recording is not being uploaded any more")
	ErrUploadIncomplete = errors.New("parts of the file have not arrived")
	ErrCannotRetry      = errors.New("trying this file again cannot help")
	ErrInUse            = errors.New("a programme or a show uses this recording")
	ErrNotReady         = errors.New("the recording cannot be played yet")
	ErrStorageFull      = errors.New("there is no space for this file")
)

type Recording struct {
	ID         string
	Title      string
	Artist     string
	RightsNote string
	Status     Status
	Failure    FailureReason
	// UploadID is empty until the first address is signed.
	UploadID      string
	OriginalBytes int64
	HasOriginal   bool // space is reserved for it from the beginning
	Published     Published
	CreatedAt     time.Time
	ChangedAt     time.Time
}

// Published is what guests play. It is empty until the recording is ready.
type Published struct {
	Kind          Kind
	Duration      time.Duration
	Bytes         int64
	PlayableKey   string
	VoiceTrackKey string
}

func Announce(id, title, artist, rightsNote string, bytes int64, now time.Time) (Recording, error) {
	announced := Recording{
		ID: id, Title: strings.TrimSpace(title), Artist: strings.TrimSpace(artist), RightsNote: strings.TrimSpace(rightsNote),
		Status: Uploading, OriginalBytes: bytes, HasOriginal: true, CreatedAt: now, ChangedAt: now,
	}
	switch {
	case !hasLength(announced.Title, longestName), !hasLength(announced.Artist, longestName), bytes < 1, bytes > MaximumBytes:
		return Recording{}, ErrInvalidDetails
	case !hasLength(announced.RightsNote, longestNote):
		return Recording{}, ErrRightsMissing
	}
	return announced, nil
}

func hasLength(text string, longest int) bool {
	return text != "" && utf8.ValidString(text) && utf8.RuneCountInString(text) <= longest
}

// Part is a piece of the file that is sent on its own.
type Part struct {
	Number int
	Offset int64
	Bytes  int64
}

// MissingParts compares the plan with what has arrived. A part of the wrong size
// counts as missing.
func (recording Recording) MissingParts(arrived map[int]int64) []Part {
	missing := []Part{}
	for offset := int64(0); offset < recording.OriginalBytes; offset += PartBytes {
		part := Part{Number: int(offset/PartBytes) + 1, Offset: offset, Bytes: min(PartBytes, recording.OriginalBytes-offset)}
		if arrived[part.Number] != part.Bytes {
			missing = append(missing, part)
		}
	}
	return missing
}

// IsUploaded also answers a completion that is sent twice.
func (recording Recording) IsUploaded() bool {
	return recording.Status == Processing || recording.Status == Ready || recording.Status == Failed
}

func (recording Recording) Process(now time.Time) (Recording, error) {
	if recording.Status != Uploading {
		return recording, ErrUploadOver
	}
	recording.UploadID = ""
	return recording.move(Processing, "", now), nil
}

// AttemptEndsAt also names the attempt that is running: every one has its own.
func (recording Recording) AttemptEndsAt() time.Time {
	return recording.ChangedAt.Add(ProcessingLimit)
}

func (recording Recording) CanRetry() bool {
	return recording.Status == Failed && slices.Contains(worthRetrying, recording.Failure)
}

func (recording Recording) Retry(now time.Time) (Recording, error) {
	if !recording.CanRetry() {
		return recording, ErrCannotRetry
	}
	return recording.move(Processing, "", now), nil
}

// Publish accepts an answer that comes after everybody stopped waiting: the
// files are there, so there is no reason to do the work again.
func (recording Recording) Publish(published Published, now time.Time) (changed Recording, isNew bool) {
	if recording.Status != Processing && recording.Status != Failed {
		return recording, false
	}
	recording.Published = published
	return recording.move(Ready, "", now), true
}

// Fail ignores an attempt that is not the running one: its file may have been
// fine, only its machine was too slow.
func (recording Recording) Fail(reason FailureReason, attempt, now time.Time) (changed Recording, isNew bool) {
	if recording.Status != Processing || attempt.UnixMilli() != recording.AttemptEndsAt().UnixMilli() {
		return recording, false
	}
	return recording.move(Failed, reason, now), true
}

func (recording Recording) Remove(now time.Time) Recording {
	return recording.move(Removed, recording.Failure, now)
}

// NeedsOriginal is false once the uploaded file can no longer be of any use.
func (recording Recording) NeedsOriginal() bool {
	return recording.Status == Uploading || recording.Status == Processing || recording.CanRetry()
}

func (recording Recording) WithoutOriginal() Recording {
	recording.HasOriginal = false
	return recording
}

// Overdue closes what nobody will finish. An upload that stopped is thrown away.
func (recording Recording) Overdue(now time.Time) (changed Recording, isOverdue bool) {
	waited := now.Sub(recording.ChangedAt)
	switch {
	case recording.Status == Uploading && waited >= UploadLimit:
		return recording.Remove(now), true
	case recording.Status == Processing && waited >= ProcessingLimit:
		return recording.move(Failed, TimedOut, now), true
	default:
		return recording, false
	}
}

func (recording Recording) move(status Status, reason FailureReason, now time.Time) Recording {
	recording.Status, recording.Failure, recording.ChangedAt = status, reason, now
	return recording
}
