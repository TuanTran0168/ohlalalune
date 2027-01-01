package show

import (
	"slices"
	"testing"
	"time"
)

func TestASongIsTheSameWhereverItIsPlayed(t *testing.T) {
	same := [][2]Source{
		{{Kind: SourceYouTube, VideoID: "abcdef", StartAt: time.Second}, {Kind: SourceYouTube, VideoID: "abcdef", StartAt: time.Second}},
		{{Kind: SourceLicensedAudio, URL: "/a", VoiceTrackURL: "/voice"}, {Kind: SourceLicensedAudio, URL: "/a"}},
	}
	for _, pair := range same {
		if pair[0].SongKey() != pair[1].SongKey() {
			t.Errorf("%s and %s", pair[0].SongKey(), pair[1].SongKey())
		}
	}
	different := []Source{
		{Kind: SourceYouTube, VideoID: "abcdef"}, {Kind: SourceYouTube, VideoID: "abcdef", StartAt: time.Minute}, {Kind: SourceYouTube, VideoID: "ghijkl"},
		{Kind: SourceLicensedAudio, URL: "/a"}, {Kind: SourceLicensedVideo, URL: "/a"}, {Kind: SourceSynthesized, ArrangementKey: "rain_waltz"},
	}
	keys := map[string]bool{}
	for _, source := range different {
		keys[source.SongKey()] = true
	}
	if len(keys) != len(different) {
		t.Errorf("%v", keys)
	}
}

func isKnown(timeline Timeline, performance Performance) bool {
	return slices.Contains(timeline.KnownSongs(), KnownSong{performance.Source.SongKey(), performance.Title, performance.Artist})
}

func TestAnEncoreIsNoSecretAnyMoreOnceItIsSung(t *testing.T) {
	timeline, goodbyeAt := eveningWithEncore()
	secret := encore()
	secret.Performance = sung("/secret")
	if isKnown(timeline, secret.Performance) {
		t.Fatal("the encore is told")
	}
	changed, err := timeline.AddEncore(secret, goodbyeAt)
	if err != nil {
		t.Fatal(err)
	}
	if !isKnown(changed, secret.Performance) {
		t.Errorf("%v", changed.KnownSongs())
	}
}

func TestWhenASongIsHeardNext(t *testing.T) {
	timeline := evening()
	timeline.Performances = map[string]Performance{"first": sung("/first"), "default": sung("/second")}
	first, second := sung("/first").Source.SongKey(), sung("/second").Source.SongKey()
	firstAt, secondAt := startsAt.Add(4*time.Second), startsAt.Add(244*time.Second)
	hour := timeline.TotalDuration()

	open := timeline
	open.Mode = ModeLoop
	for name, test := range map[string]struct {
		timeline Timeline
		songKey  string
		now      time.Time
		at       time.Time
	}{
		"before the evening":   {timeline, second, startsAt.Add(-time.Hour), startsAt},
		"later this evening":   {timeline, second, startsAt.Add(10 * time.Second), secondAt},
		"on stage":             {timeline, first, startsAt.Add(10 * time.Second), firstAt},
		"sung already":         {timeline, first, startsAt.Add(300 * time.Second), time.Time{}},
		"after the evening":    {timeline, second, startsAt.Add(2 * time.Hour), time.Time{}},
		"nowhere":              {timeline, "another", startsAt, time.Time{}},
		"on stage in a room":   {open, second, startsAt.Add(5*hour + 250*time.Second), secondAt.Add(5 * hour)},
		"in this round":        {open, second, startsAt.Add(5*hour + 10*time.Second), secondAt.Add(5 * hour)},
		"in the next round":    {open, first, startsAt.Add(5*hour + 250*time.Second), firstAt.Add(6 * hour)},
		"at the last interval": {open, second, startsAt.Add(6*hour - time.Millisecond), secondAt.Add(6 * hour)},
	} {
		at, isPlayed := test.timeline.NextHearing(test.songKey, test.now)
		if !at.Equal(test.at) || isPlayed == test.at.IsZero() {
			t.Errorf("%s: %v, expected %v", name, at, test.at)
		}
	}
	open.Status = StatusCancelled
	if _, isPlayed := open.NextHearing(first, startsAt); isPlayed {
		t.Error("the room is closed")
	}
}

func TestTheMostSungKindOfMusicComesFirst(t *testing.T) {
	music := room("", "one", "two", "three", "four", "five")
	for identifier, genre := range map[string]Genre{"one": GenreJazz, "two": GenreBallad, "three": GenreFolk, "four": GenreJazz, "five": ""} {
		performance := music.Performances[identifier]
		performance.Genre = genre
		music.Performances[identifier] = performance
	}
	if genres := music.Genres(startsAt); !slices.Equal(genres, []Genre{GenreJazz, GenreBallad, GenreFolk}) {
		t.Errorf("%v", genres)
	}
	if genres := (Timeline{}).Genres(startsAt); genres == nil || len(genres) != 0 {
		t.Errorf("a show without songs has %#v", genres)
	}
}

func TestATuneOfTheHouseHasItsKindOfMusicWithoutBeingTold(t *testing.T) {
	music := room("", "swing", "named", "unknown")
	music.Performances["swing"] = Performance{Source: Source{Kind: SourceSynthesized, ArrangementKey: "cellar_swing"}}
	music.Performances["named"] = Performance{Genre: GenreAcoustic, Source: Source{Kind: SourceSynthesized, ArrangementKey: "cellar_swing"}}
	music.Performances["unknown"] = Performance{Source: Source{Kind: SourceYouTube, VideoID: "video"}}
	if genres := music.Genres(startsAt); !slices.Equal(genres, []Genre{GenreJazz, GenreAcoustic}) {
		t.Errorf("%v", genres)
	}
}

func TestARoomByTheHourHasTheMusicOfThisHour(t *testing.T) {
	music := clockRoom()
	for identifier, genre := range map[string]Genre{"one": GenreBallad, "two": GenreJazz, "three": GenreBolero} {
		performance := music.Performances[identifier]
		performance.Genre = genre
		music.Performances[identifier] = performance
	}
	late := startsAt.Add(music.DayParts[1].Offset)
	// The evening is cut in two by the beginning of the round.
	if genres := music.Genres(startsAt); !slices.Equal(genres, []Genre{GenreBallad, GenreBolero}) {
		t.Errorf("in the evening: %v", genres)
	}
	if genres := music.Genres(late); !slices.Equal(genres, []Genre{GenreJazz}) {
		t.Errorf("late: %v", genres)
	}
}
