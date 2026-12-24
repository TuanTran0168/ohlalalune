package recording

import (
	"errors"
	"slices"
	"strings"
	"testing"
	"time"
)

var now = time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC)

func announced(t *testing.T, bytes int64) Recording {
	t.Helper()
	recording, err := Announce("song", " Song ", "Somebody", "My own voice", bytes, now)
	if err != nil {
		t.Fatal(err)
	}
	return recording
}

func processing(t *testing.T) Recording {
	t.Helper()
	recording, err := announced(t, 1).Process(now)
	if err != nil {
		t.Fatal(err)
	}
	return recording
}

func TestAnnounce(t *testing.T) {
	if recording := announced(t, MaximumBytes); recording.Title != "Song" || recording.Status != Uploading {
		t.Errorf("%+v", recording)
	}
	for name, testCase := range map[string]struct {
		title, artist, note string
		bytes               int64
		err                 error
	}{
		"no title":     {" ", "Somebody", "mine", 1, ErrInvalidDetails},
		"no artist":    {"Song", "", "mine", 1, ErrInvalidDetails},
		"an essay":     {strings.Repeat("ạ", longestName+1), "Somebody", "mine", 1, ErrInvalidDetails},
		"an empty one": {"Song", "Somebody", "mine", 0, ErrInvalidDetails},
		"too large":    {"Song", "Somebody", "mine", MaximumBytes + 1, ErrInvalidDetails},
		"no rights":    {"Song", "Somebody", "", 1, ErrRightsMissing},
	} {
		if _, err := Announce("song", testCase.title, testCase.artist, testCase.note, testCase.bytes, now); !errors.Is(err, testCase.err) {
			t.Errorf("%s: %v", name, err)
		}
	}
}

func TestOnlyWhatIsMissingIsSentAgain(t *testing.T) {
	recording := announced(t, 2*PartBytes+5)
	all := []Part{{1, 0, PartBytes}, {2, PartBytes, PartBytes}, {3, 2 * PartBytes, 5}}
	if missing := recording.MissingParts(nil); !slices.Equal(missing, all) {
		t.Errorf("%v", missing)
	}
	if missing := recording.MissingParts(map[int]int64{1: PartBytes, 2: PartBytes - 1, 3: 5}); !slices.Equal(missing, all[1:2]) {
		t.Errorf("%v", missing)
	}
	if missing := announced(t, PartBytes).MissingParts(nil); len(missing) != 1 {
		t.Errorf("a file of exactly one part has %d", len(missing))
	}
}

func TestLateAnswersCountAndRepeatedOnesDoNot(t *testing.T) {
	late, isOverdue := processing(t).Overdue(now.Add(ProcessingLimit))
	if !isOverdue || late.Failure != TimedOut || !late.CanRetry() || !late.NeedsOriginal() {
		t.Fatalf("%+v", late)
	}
	published := Published{Kind: Audio, PlayableKey: "song.m4a"}
	ready, isNew := late.Publish(published, now)
	if !isNew || ready.Status != Ready || ready.Failure != "" || ready.Published != published || ready.NeedsOriginal() {
		t.Errorf("%+v", ready)
	}
	if _, isNew := ready.Publish(published, now); isNew {
		t.Error("the same answer counted twice")
	}
	if _, isNew := ready.Fail(Broken, ready.AttemptEndsAt(), now); isNew {
		t.Error("a finished recording failed afterwards")
	}
	if _, isNew := ready.Remove(now).Publish(published, now); isNew {
		t.Error("a removed recording came back")
	}
}

func TestRetryOnlyWhenItCanHelp(t *testing.T) {
	for reason, isWorthIt := range map[FailureReason]bool{Broken: true, TimedOut: true, NotMedia: false, TooLong: false, Missing: true} {
		started := processing(t)
		failed, _ := started.Fail(reason, started.AttemptEndsAt(), now)
		retried, err := failed.Retry(now)
		if isWorthIt != (err == nil) || isWorthIt != failed.NeedsOriginal() || isWorthIt && (retried.Status != Processing || retried.Failure != "") {
			t.Errorf("%s: %v, %+v", reason, err, retried)
		}
	}
	if _, err := processing(t).Retry(now); !errors.Is(err, ErrCannotRetry) {
		t.Errorf("while it is being prepared: %v", err)
	}
}

func TestAnOldAttemptCannotFailTheNewOne(t *testing.T) {
	first := processing(t)
	late, _ := first.Overdue(now.Add(ProcessingLimit))
	second, err := late.Retry(now.Add(ProcessingLimit))
	if err != nil {
		t.Fatal(err)
	}
	if _, isNew := second.Fail(Broken, first.AttemptEndsAt(), now); isNew {
		t.Error("the first attempt ended the second")
	}
	if ready, isNew := second.Publish(Published{Kind: Audio}, now); !isNew || ready.Status != Ready {
		t.Error("a good answer is good from any attempt")
	}
}

func TestAStoppedUploadIsThrownAway(t *testing.T) {
	recording := announced(t, 1)
	if _, isOverdue := recording.Overdue(now.Add(UploadLimit - 1)); isOverdue {
		t.Error("too early")
	}
	if removed, isOverdue := recording.Overdue(now.Add(UploadLimit)); !isOverdue || removed.Status != Removed {
		t.Errorf("%+v", removed)
	}
	if _, err := recording.Remove(now).Process(now); !errors.Is(err, ErrUploadOver) {
		t.Errorf("a removed upload: %v", err)
	}
}
