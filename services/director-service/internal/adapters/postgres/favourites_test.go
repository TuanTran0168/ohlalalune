package postgres

import (
	"errors"
	"slices"
	"strconv"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/cache"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/scene"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

func favourites(now time.Time) application.Favourites {
	return application.Favourites{Work: work(), Shows: cache.NewShows(work().Direct().Shows), Limiter: allowAll{}, Clock: stubClock{now}}
}

// newSong is one that no other test plays.
func newSong() string { return "/media/" + identifiers.NewID() }

func showWith(t *testing.T, mode show.Mode, startsAt time.Time, addresses ...string) show.Timeline {
	t.Helper()
	plan := programme.Programme{Title: "Evening with " + strconv.Itoa(len(addresses)), Mode: mode, SceneryKeys: []string{"velvet_room"}, StartsAt: startsAt}
	for _, address := range addresses {
		plan.Performances = append(plan.Performances, programme.PlannedPerformance{Key: address, Mood: scene.MoodWarm, Performance: show.Performance{
			Title: "Title of " + address, Artist: "The house band", RightsNote: "Our own", Duration: 3 * time.Minute, Source: show.Source{Kind: show.SourceLicensedAudio, URL: address},
		}})
		plan.RunningOrder = append(plan.RunningOrder, programme.PlannedSegment{Kind: show.SegmentSong, SongKey: address})
	}
	timeline, err := application.ImportProgramme{Work: work(), Identifiers: identifiers}.Execute(t.Context(), plan)
	if err != nil {
		t.Fatal(err)
	}
	return timeline
}

func like(t *testing.T, visitor guest.Guest, timeline show.Timeline, address string) (favouriteID string) {
	t.Helper()
	for performanceID, performance := range timeline.Performances {
		if performance.Source.URL == address {
			favouriteID, err := favourites(time.Now()).Like(t.Context(), visitor, timeline.ShowID, performanceID)
			if err != nil {
				t.Fatal(err)
			}
			return favouriteID
		}
	}
	t.Fatal("the show has no such song")
	return ""
}

func TestALikedSongIsKnownInEveryShow(t *testing.T) {
	now, liked, other := moment(), newSong(), newSong()
	evening := showWith(t, show.ModeOnce, now.Add(time.Hour), liked, other)
	room := showWith(t, show.ModeLoop, now.Add(-time.Minute), other, liked)
	visitor, stranger := newGuest(t, "an"), newGuest(t, "binh")
	favouriteID := like(t, visitor, evening, liked)
	if again := like(t, visitor, room, liked); again != favouriteID {
		t.Error("the same song is kept twice")
	}
	for _, timeline := range []show.Timeline{evening, room} {
		found, err := favourites(now).InShow(t.Context(), visitor, timeline.ShowID, timeline.Revision)
		if err != nil || len(found) != 1 {
			t.Fatalf("%v, %v", found, err)
		}
		for performanceID, foundID := range found {
			if timeline.Performances[performanceID].Source.URL != liked || foundID != favouriteID {
				t.Errorf("%v", found)
			}
		}
	}

	// The room comes to it in two minutes, the evening in an hour.
	listed, err := favourites(now).List(t.Context(), visitor)
	if err != nil || len(listed) != 1 || listed[0].Title != "Title of "+liked || listed[0].Next == nil {
		t.Fatalf("%+v, %v", listed, err)
	}
	if next := *listed[0].Next; next.ShowID != room.ShowID || !next.At.Equal(now.Add(2*time.Minute)) || next.Mode != show.ModeLoop {
		t.Errorf("%+v", next)
	}

	closeRoom(t, room.ShowID)
	if listed, err = favourites(now).List(t.Context(), visitor); err != nil || listed[0].Next == nil || listed[0].Next.ShowID != evening.ShowID {
		t.Errorf("%+v, %v", listed, err)
	}
	if err := favourites(now).Drop(t.Context(), stranger, favouriteID); err != nil {
		t.Fatal(err)
	}
	if listed, _ = favourites(now).List(t.Context(), visitor); len(listed) != 1 {
		t.Error("somebody else dropped it")
	}
	if err := favourites(now).Drop(t.Context(), visitor, favouriteID); err != nil {
		t.Fatal(err)
	}
	if listed, _ = favourites(now).List(t.Context(), visitor); len(listed) != 0 {
		t.Errorf("%+v", listed)
	}
	if _, err := favourites(now).Like(t.Context(), visitor, evening.ShowID, "not-in-it"); !errors.Is(err, application.ErrSongNotFound) {
		t.Errorf("%v", err)
	}
	if err := favourites(now).Drop(t.Context(), visitor, "not-an-identifier"); !errors.Is(err, application.ErrSongNotFound) {
		t.Errorf("%v", err)
	}
}

func TestASongThatJustCameIntoTheRoomCanBeLiked(t *testing.T) {
	now, before, after := moment(), newSong(), newSong()
	room, visitor := showWith(t, show.ModeLoop, now, before), newGuest(t, "an")
	kept := favourites(now) // remembers the room for a second
	if _, err := kept.InShow(t.Context(), visitor, room.ShowID, room.Revision); err != nil {
		t.Fatal(err)
	}
	changed, err := room.PlayOn(showWith(t, show.ModeLoop, now, after), now)
	if err != nil {
		t.Fatal(err)
	}
	if err := work().Direct().Shows.Save(t.Context(), changed, application.EventRoomChanged); err != nil {
		t.Fatal(err)
	}
	for performanceID := range changed.Performances {
		if _, err := kept.Like(t.Context(), visitor, room.ShowID, performanceID); err != nil {
			t.Fatal(err)
		}
		found, err := kept.InShow(t.Context(), visitor, room.ShowID, changed.Revision)
		if err != nil || found[performanceID] == "" {
			t.Errorf("%v, %v", found, err)
		}
	}
}

func TestAGuestKeepsOnlySoManySongs(t *testing.T) {
	visitor, store := newGuest(t, "an"), work().Direct().Favourites
	put := func(key string) error {
		_, err := store.Put(t.Context(), visitor.ID, application.FavouriteSong{Key: key, Title: key}, time.Now(), 2)
		return err
	}
	if err := errors.Join(put("one"), put("two"), put("two")); err != nil {
		t.Fatal(err)
	}
	if err := put("three"); !errors.Is(err, application.ErrTooManyFavourites) {
		t.Errorf("%v", err)
	}
}

func favouriteNotices(t *testing.T, visitor guest.Guest) (showIDs []string, songs []string) {
	t.Helper()
	listed, err := notices(system.Clock{}).List(t.Context(), visitor)
	if err != nil {
		t.Fatal(err)
	}
	for _, item := range listed {
		if item.Kind == notice.FavouriteSong {
			showIDs, songs = append(showIDs, item.ShowID), append(songs, item.Subject)
		}
	}
	return showIDs, songs
}

func TestAGuestHearsOfOneEveningWithAFavouriteSongADay(t *testing.T) {
	now, liked, other := moment(), newSong(), newSong()
	showWith(t, show.ModeLoop, now.Add(-time.Minute), liked)
	later := showWith(t, show.ModeOnce, now.Add(50*time.Hour), other, liked)
	first := showWith(t, show.ModeOnce, now.Add(48*time.Hour), liked, other)
	showWith(t, show.ModeOnce, now.Add(9*24*time.Hour), liked)
	visitor, reminded, silent := newGuest(t, "an"), newGuest(t, "binh"), newGuest(t, "chi")
	like(t, visitor, first, liked)
	like(t, reminded, first, liked)
	ask(t, reminded, first.ShowID, notice.WishReminder, now)

	announce := func(at time.Time) {
		t.Helper()
		if err := herald(at).Announce(t.Context()); err != nil {
			t.Fatal(err)
		}
	}
	announce(now)
	announce(now.Add(time.Hour))
	if showIDs, songs := favouriteNotices(t, visitor); !slices.Equal(showIDs, []string{first.ShowID}) || songs[0] != "Title of "+liked {
		t.Errorf("%v about %v", showIDs, songs)
	}
	// Whoever waits for an evening knows of it, and hears of the next one.
	if showIDs, _ := favouriteNotices(t, reminded); !slices.Equal(showIDs, []string{later.ShowID}) {
		t.Errorf("%v", showIDs)
	}
	if showIDs, _ := favouriteNotices(t, silent); len(showIDs) != 0 {
		t.Errorf("%v", showIDs)
	}
	announce(now.Add(25 * time.Hour))
	if showIDs, _ := favouriteNotices(t, visitor); len(showIDs) != 2 || !slices.Contains(showIDs, later.ShowID) {
		t.Errorf("a day later: %v", showIDs)
	}
}

func TestNobodyIsSentToASoldOutEvening(t *testing.T) {
	now, liked := moment(), newSong()
	timeline := showWith(t, show.ModeOnce, now.Add(2*time.Hour), liked)
	if err := house().Sell(t.Context(), newManager(t), timeline.ShowID, application.SaleTerms{Points: 5, Capacity: 1, IsOpen: true}); err != nil {
		t.Fatal(err)
	}
	visitor := newGuest(t, "an")
	like(t, visitor, timeline, liked)
	isUntold := func() bool {
		readers, err := work().Direct().Notices.ListUntoldOfFavourites(t.Context(), now, now.Add(notice.FavouritesAhead), now, 1000)
		if err != nil {
			t.Fatal(err)
		}
		return slices.ContainsFunc(readers, func(reader application.Reader) bool { return reader.GuestID == visitor.ID })
	}
	if !isUntold() {
		t.Fatal("there is a place")
	}
	if _, err := buy(t, newGuest(t, "first"), timeline.ShowID, 5); err != nil {
		t.Fatal(err)
	}
	if isUntold() {
		t.Error("the evening is sold out")
	}
}
