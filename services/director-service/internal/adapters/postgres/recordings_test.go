package postgres

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"maps"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

// shelf is an object store in memory. The real one is tested in shared/go.
type shelf struct {
	mutex     sync.Mutex
	uploads   map[string]map[int]int64
	originals map[string]int64
	published map[string]bool
	failure   error
}

func newShelf() *shelf {
	return &shelf{uploads: map[string]map[int]int64{}, originals: map[string]int64{}, published: map[string]bool{}}
}

func (shelf *shelf) BeginUpload(context.Context, string) (string, error) {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	uploadID := identifiers.NewID()
	shelf.uploads[uploadID] = map[int]int64{}
	return uploadID, shelf.failure
}

func (shelf *shelf) ArrivedParts(_ context.Context, _, uploadID string) (map[int]int64, error) {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	parts, exists := shelf.uploads[uploadID]
	if !exists {
		return nil, application.ErrUploadGone
	}
	return maps.Clone(parts), nil
}

func (shelf *shelf) SignPart(_ context.Context, _, uploadID string, _ recording.Part) (string, error) {
	return uploadID, nil
}

func (shelf *shelf) Assemble(_ context.Context, recordingID, uploadID string) error {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	parts, exists := shelf.uploads[uploadID]
	if !exists {
		return application.ErrUploadGone
	}
	delete(shelf.uploads, uploadID)
	for _, bytes := range parts {
		shelf.originals[recordingID] += bytes
	}
	return nil
}

func (shelf *shelf) OriginalBytes(_ context.Context, recordingID string) (int64, error) {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	return shelf.originals[recordingID], nil
}

func (shelf *shelf) AbandonUpload(_ context.Context, _, uploadID string) error {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	delete(shelf.uploads, uploadID)
	return shelf.failure
}

func (shelf *shelf) DeleteOriginal(_ context.Context, recordingID string) error {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	if shelf.failure == nil {
		delete(shelf.originals, recordingID)
	}
	return shelf.failure
}

func (shelf *shelf) DeletePublished(_ context.Context, recordingID string) error {
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	maps.DeleteFunc(shelf.published, func(key string, _ bool) bool { return strings.HasPrefix(key, recordingID) })
	return shelf.failure
}

func (shelf *shelf) send(t *testing.T, parts []application.SignedPart) {
	t.Helper()
	shelf.mutex.Lock()
	defer shelf.mutex.Unlock()
	for _, part := range parts {
		shelf.uploads[part.URL][part.Number] = part.Bytes
	}
}

const plentyOfSpace = 1 << 50

func archive(shelf *shelf, now time.Time) application.Recordings {
	return application.Recordings{Work: work(), Files: shelf, Identifiers: identifiers, Clock: stubClock{now}, LimitBytes: plentyOfSpace}
}

func moment() time.Time { return time.Now().UTC().Truncate(time.Millisecond) }

func details(bytes int64) application.RecordingDetails {
	return application.RecordingDetails{Title: "Song", Artist: "Somebody", RightsNote: "My own voice", HasRights: true, Bytes: bytes}
}

func newUpload(t *testing.T, recordings application.Recordings, bytes int64) recording.Recording {
	t.Helper()
	announced, err := recordings.Begin(t.Context(), newManager(t), details(bytes))
	if err != nil {
		t.Fatal(err)
	}
	return announced
}

func publishedAs(recordingID string) recording.Published {
	return recording.Published{Kind: recording.Audio, Duration: time.Minute, Bytes: 10, PlayableKey: recordingID + ".m4a", VoiceTrackKey: recordingID + ".json"}
}

func newReadyRecording(t *testing.T, shelf *shelf) recording.Recording {
	t.Helper()
	recordings := archive(shelf, moment())
	announced := newUpload(t, recordings, 5)
	parts, err := recordings.SignParts(t.Context(), announced.ID)
	if err != nil {
		t.Fatal(err)
	}
	shelf.send(t, parts)
	if _, err := recordings.Complete(t.Context(), announced.ID); err != nil {
		t.Fatal(err)
	}
	if err := recordings.Settle(t.Context(), application.Preparation{RecordingID: announced.ID, Published: publishedAs(announced.ID)}); err != nil {
		t.Fatal(err)
	}
	return find(t, announced.ID)
}

func find(t *testing.T, recordingID string) recording.Recording {
	t.Helper()
	found, err := work().Direct().Recordings.Find(t.Context(), recordingID)
	if err != nil {
		t.Fatal(err)
	}
	return found
}

func countJobs(t *testing.T, recordingID string) (count int) {
	t.Helper()
	if err := pool.QueryRow(t.Context(), `SELECT count(*) FROM outbox_messages WHERE topic = 'ohlalalune.media.command.v1' AND payload->'data'->>'recordingId' = $1`, recordingID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	return count
}

func TestAnUploadContinuesAfterALostConnection(t *testing.T) {
	shelf := newShelf()
	recordings := archive(shelf, moment())
	announced := newUpload(t, recordings, 2*recording.PartBytes+1)
	if _, err := recordings.Complete(t.Context(), announced.ID); !errors.Is(err, recording.ErrUploadIncomplete) {
		t.Fatalf("before anything was sent: %v", err)
	}
	// Two browser tabs ask at the same moment and must share one upload.
	var waitGroup sync.WaitGroup
	for range 2 {
		waitGroup.Go(func() {
			if parts, err := recordings.SignParts(t.Context(), announced.ID); err != nil || len(parts) != 3 {
				t.Errorf("%d parts, %v", len(parts), err)
			}
		})
	}
	waitGroup.Wait()
	if len(shelf.uploads) != 1 {
		t.Fatalf("%d uploads", len(shelf.uploads))
	}
	parts, err := recordings.SignParts(t.Context(), announced.ID)
	if err != nil {
		t.Fatal(err)
	}
	shelf.send(t, parts[:2])
	if _, err := recordings.Complete(t.Context(), announced.ID); !errors.Is(err, recording.ErrUploadIncomplete) {
		t.Fatalf("with a missing part: %v", err)
	}
	if parts, err = recordings.SignParts(t.Context(), announced.ID); err != nil || len(parts) != 1 || parts[0].Number != 3 {
		t.Fatalf("%+v, %v", parts, err)
	}
	shelf.send(t, parts)
	for range 10 { // an impatient finger, or a lost answer
		waitGroup.Go(func() {
			if completed, err := recordings.Complete(t.Context(), announced.ID); err != nil || completed.Status != recording.Processing {
				t.Errorf("%s, %v", completed.Status, err)
			}
		})
	}
	waitGroup.Wait()
	if jobs := countJobs(t, announced.ID); jobs != 1 {
		t.Errorf("%d jobs", jobs)
	}
	if _, err := recordings.SignParts(t.Context(), announced.ID); !errors.Is(err, recording.ErrUploadOver) {
		t.Errorf("after the upload: %v", err)
	}
}

func TestManyUploadsAtOnceStayWithinTheLimit(t *testing.T) {
	recordings, member := archive(newShelf(), moment()), newManager(t)
	used, err := work().Direct().Recordings.ReserveSpace(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	recordings.LimitBytes = used + 5*(100+recording.LargestPublished)
	var accepted atomic.Int32
	var waitGroup sync.WaitGroup
	for range 20 {
		waitGroup.Go(func() {
			_, err := recordings.Begin(t.Context(), member, details(100))
			if err == nil {
				accepted.Add(1)
			} else if !errors.Is(err, recording.ErrStorageFull) {
				t.Error(err)
			}
		})
	}
	waitGroup.Wait()
	if accepted.Load() != 5 {
		t.Errorf("%d uploads were accepted", accepted.Load())
	}
}

func TestNothingIsUploadedWithoutTheRight(t *testing.T) {
	mine := details(1)
	mine.HasRights = false
	if _, err := archive(newShelf(), moment()).Begin(t.Context(), newManager(t), mine); !errors.Is(err, recording.ErrRightsMissing) {
		t.Errorf("got %v", err)
	}
}

// The worker had published the files and died before it could say so.
func TestARemovedRecordingLeavesNoFilesNobodyToldAbout(t *testing.T) {
	shelf, now := newShelf(), moment()
	announced := newUpload(t, archive(shelf, now), 1)
	if _, err := archive(shelf, now).SignParts(t.Context(), announced.ID); err != nil {
		t.Fatal(err)
	}
	shelf.published[announced.ID+".mp4"] = true
	if err := archive(shelf, now).Remove(t.Context(), newManager(t), announced.ID); err != nil {
		t.Fatal(err)
	}
	isRemembered := func(at time.Time) bool {
		archivist := application.Archivist{Recordings: archive(shelf, at)}
		if err := archivist.Tidy(t.Context()); err != nil || len(shelf.published) != 0 {
			t.Fatalf("%v, %v", shelf.published, err)
		}
		removed, err := work().Direct().Recordings.ListRemoved(t.Context(), 100)
		if err != nil {
			t.Fatal(err)
		}
		return slices.ContainsFunc(removed, func(one recording.Recording) bool { return one.ID == announced.ID })
	}
	if !isRemembered(now) {
		t.Error("it was forgotten while its signed addresses still work")
	}
	if isRemembered(now.Add(recording.AddressLifetime)) {
		t.Error("it is never forgotten")
	}
}

func TestFilesNobodyNeedsAreDeleted(t *testing.T) {
	shelf, now := newShelf(), moment()
	ready := newReadyRecording(t, shelf)
	shelf.published[ready.Published.PlayableKey] = true
	stopped := newUpload(t, archive(shelf, now.Add(-recording.UploadLimit)), 1)
	if _, err := archive(shelf, now).SignParts(t.Context(), stopped.ID); err != nil {
		t.Fatal(err)
	}
	archivist := application.Archivist{Recordings: archive(shelf, now), Logger: slog.New(slog.NewTextHandler(io.Discard, nil))}
	if err := archivist.Tidy(t.Context()); err != nil {
		t.Fatal(err)
	}
	if found := find(t, ready.ID); found.HasOriginal || len(shelf.originals) != 0 {
		t.Errorf("the original is still there: %+v, %v", found, shelf.originals)
	}
	if len(shelf.uploads) != 0 {
		t.Error("the stopped upload still takes space")
	}
	if _, err := work().Direct().Recordings.Find(t.Context(), stopped.ID); !errors.Is(err, recording.ErrNotFound) {
		t.Errorf("the stopped upload: %v", err)
	}

	if err := archive(shelf, now).Remove(t.Context(), newManager(t), ready.ID); err != nil {
		t.Fatal(err)
	}
	shelf.failure = errors.New("the object store is away")
	if err := archivist.Tidy(t.Context()); err == nil {
		t.Error("nobody noticed that the object store is away")
	}
	removed, err := work().Direct().Recordings.ListRemoved(t.Context(), 100)
	if err != nil || len(removed) == 0 {
		t.Fatalf("the recording was forgotten before its files: %v, %v", removed, err)
	}
	shelf.failure = nil
	// By then no signed address works any more.
	archivist.Recordings = archive(shelf, now.Add(recording.AddressLifetime))
	if err := archivist.Tidy(t.Context()); err != nil || len(shelf.published) != 0 {
		t.Errorf("%v, %v", shelf.published, err)
	}
	if removed, err = work().Direct().Recordings.ListRemoved(t.Context(), 100); err != nil || len(removed) != 0 {
		t.Errorf("%v, %v", removed, err)
	}
}

func TestAnAnswerAboutARemovedRecordingLeavesNoFiles(t *testing.T) {
	shelf := newShelf()
	recordings := archive(shelf, moment())
	announced := newUpload(t, recordings, 1)
	if err := recordings.Remove(t.Context(), newManager(t), announced.ID); err != nil {
		t.Fatal(err)
	}
	published := publishedAs(announced.ID)
	shelf.published[published.PlayableKey] = true
	if err := recordings.Settle(t.Context(), application.Preparation{RecordingID: announced.ID, Published: published}); err != nil || len(shelf.published) != 0 {
		t.Errorf("%v, %v", shelf.published, err)
	}
}

func TestFailuresAreExplainedAndCanBeRetried(t *testing.T) {
	shelf, now := newShelf(), moment()
	recordings := archive(shelf, now.Add(-recording.ProcessingLimit))
	announced := newUpload(t, recordings, 1)
	parts, err := recordings.SignParts(t.Context(), announced.ID)
	if err != nil {
		t.Fatal(err)
	}
	shelf.send(t, parts)
	if _, err := recordings.Complete(t.Context(), announced.ID); err != nil {
		t.Fatal(err)
	}
	recordings = archive(shelf, now)
	if err := (application.Archivist{Recordings: recordings}).Tidy(t.Context()); err != nil {
		t.Fatal(err)
	}
	if found := find(t, announced.ID); found.Failure != recording.TimedOut || !found.HasOriginal || shelf.originals[announced.ID] != 1 {
		t.Fatalf("%+v", found)
	}
	if retried, err := recordings.Retry(t.Context(), newManager(t), announced.ID); err != nil || retried.Status != recording.Processing || countJobs(t, announced.ID) != 2 {
		t.Errorf("%+v, %d jobs, %v", retried, countJobs(t, announced.ID), err)
	}
}

func composer() application.Composer {
	return application.Composer{Work: work(), Identifiers: identifiers, Clock: stubClock{moment()}}
}

func composed(recordingID string) programme.Draft {
	return programme.Draft{Title: "Composed", SceneryKeys: []string{"jazz_cellar"}, Songs: []programme.DraftSong{{RecordingID: recordingID, Mood: scene.MoodWarm, CaptionAfter: "…"}}}
}

func TestASongStaysAsLongAsSomethingNeedsIt(t *testing.T) {
	shelf, member := newShelf(), newManager(t)
	ready, recordings := newReadyRecording(t, shelf), archive(shelf, moment())
	key, err := composer().Compose(t.Context(), member, composed(ready.ID))
	if err != nil {
		t.Fatal(err)
	}
	library := application.ComposedLibrary{Work: work(), Logger: slog.New(slog.DiscardHandler)}
	plan, err := library.Find(t.Context(), key)
	if err != nil || plan.Performances[0].Title != "Song" {
		t.Fatalf("%+v, %v", plan, err)
	}
	if entries, err := library.List(t.Context()); err != nil || len(entries) == 0 || !entries[0].IsComposed {
		t.Errorf("%+v, %v", entries, err)
	}
	house := house()
	house.Library, house.Importer = library, application.ImportProgramme{Work: work(), Identifiers: identifiers}
	timeline, err := house.Schedule(t.Context(), member, key, time.Now().Add(time.Hour), nil)
	if err != nil {
		t.Fatal(err)
	}
	if err := recordings.Remove(t.Context(), member, ready.ID); !errors.Is(err, recording.ErrInUse) {
		t.Errorf("while a programme uses it: %v", err)
	}
	if err := composer().Remove(t.Context(), member, key); err != nil {
		t.Fatal(err)
	}
	if err := recordings.Remove(t.Context(), member, ready.ID); !errors.Is(err, recording.ErrInUse) {
		t.Errorf("while a show uses it: %v", err)
	}
	if _, err := house.Cancel(t.Context(), member, timeline.ShowID); err != nil {
		t.Fatal(err)
	}
	if err := recordings.Remove(t.Context(), member, ready.ID); err != nil {
		t.Errorf("when nothing uses it: %v", err)
	}
}

// Either the programme exists and the song stays, or the song is gone and there
// is no programme.
func TestComposingAndRemovingAtTheSameMoment(t *testing.T) {
	shelf, member := newShelf(), newManager(t)
	for range 20 {
		ready, recordings := newReadyRecording(t, shelf), archive(shelf, moment())
		var composeErr, removeErr error
		var waitGroup sync.WaitGroup
		waitGroup.Go(func() { _, composeErr = composer().Compose(t.Context(), member, composed(ready.ID)) })
		waitGroup.Go(func() { removeErr = recordings.Remove(t.Context(), member, ready.ID) })
		waitGroup.Wait()
		isComposed := composeErr == nil && errors.Is(removeErr, recording.ErrInUse)
		isRemoved := removeErr == nil && errors.Is(composeErr, recording.ErrNotReady)
		if !isComposed && !isRemoved {
			t.Fatalf("composed: %v, removed: %v", composeErr, removeErr)
		}
	}
}

func TestAnEveningThatCannotBePerformedIsNotStored(t *testing.T) {
	member := newManager(t)
	ready := newReadyRecording(t, newShelf())
	onScreen, elsewhere := composed(ready.ID), composed(ready.ID)
	onScreen.Songs[0].StagingMode = show.StagingBigScreen // a sound has no picture
	elsewhere.SceneryKeys = []string{"moon_base"}
	for name, draft := range map[string]programme.Draft{"on a screen": onScreen, "on the moon": elsewhere} {
		if _, err := composer().Compose(t.Context(), member, draft); !errors.Is(err, programme.ErrInvalidDraft) {
			t.Errorf("%s: %v", name, err)
		}
	}
	for _, recordingID := range []string{identifiers.NewID(), "not-an-identifier"} {
		if _, err := composer().Compose(t.Context(), member, composed(recordingID)); !errors.Is(err, recording.ErrNotReady) {
			t.Errorf("%q: %v", recordingID, err)
		}
	}
	if err := composer().Remove(t.Context(), staff.Member{}, "not-an-identifier"); !errors.Is(err, application.ErrProgrammeNotFound) {
		t.Errorf("an unknown programme: %v", err)
	}
}
