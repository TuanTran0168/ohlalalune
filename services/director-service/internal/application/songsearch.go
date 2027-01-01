package application

import (
	"context"
	"errors"
	"slices"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	// shortestSearch spares the guest a list of everything.
	shortestSearch = 2
	longestSearch  = 80
	// mostSongsFound is what somebody reads before they type another word.
	mostSongsFound    = 20
	mostPlacesPerSong = 4
	// mostRowsRead leaves room for a song that is played in every room.
	mostRowsRead = 300
)

// FoundSong is one show that plays a song somebody looks for.
type FoundSong struct {
	SongKey string
	ShowID  string
	Title   string
	Artist  string
	// IsBeginning is true where the title begins with what was typed.
	IsBeginning bool
}

type SongIndex interface {
	// Search finds the songs with a word that begins like each of these, with or
	// without accents. It leaves out evenings with tickets: only who holds one may
	// know what is sung there.
	Search(ctx context.Context, words string, limit int) ([]FoundSong, error)
	// ListWhereabouts names, for each song, every always-open room and the first evenings.
	ListWhereabouts(ctx context.Context, songKeys []string) ([]Whereabouts, error)
}

// SongWithPlaces is a song, and where it can be heard, soonest first.
type SongWithPlaces struct {
	Title    string
	Artist   string
	Hearings []Hearing
}

// SongSearch answers where a song can be heard. It needs no session.
type SongSearch struct {
	Index SongIndex
	Shows RevisionReader
	Clock Clock
}

func (search SongSearch) Find(ctx context.Context, words string) ([]SongWithPlaces, error) {
	if length := len([]rune(words)); length < shortestSearch || length > longestSearch {
		return nil, nil
	}
	rows, err := search.Index.Search(ctx, words, mostRowsRead)
	if err != nil {
		return nil, err
	}
	type name struct{ title, artist string }
	type found struct {
		SongWithPlaces
		isBeginning bool
	}
	timelines, songs, byName := map[string]show.Timeline{}, []*found{}, map[name]*found{}
	now := search.Clock.Now()
	for _, row := range rows {
		timeline, isRead := timelines[row.ShowID]
		if !isRead {
			if timeline, err = search.Shows.Find(ctx, row.ShowID); errors.Is(err, ErrShowNotFound) {
				continue
			} else if err != nil {
				return nil, err
			}
			timelines[row.ShowID] = timeline
		}
		at, isPlayed := timeline.NextHearing(row.SongKey, now)
		if !isPlayed {
			continue
		}
		// Two recordings of one singer are one song to whoever looks for it.
		song, isKnown := byName[name{row.Title, row.Artist}]
		if !isKnown {
			song = &found{SongWithPlaces{Title: row.Title, Artist: row.Artist}, row.IsBeginning}
			byName[name{row.Title, row.Artist}], songs = song, append(songs, song)
		}
		song.Hearings = withHearing(song.Hearings, Hearing{timeline.ShowID, timeline.Title, timeline.Mode, at})
	}
	slices.SortStableFunc(songs, func(one, other *found) int {
		if one.isBeginning != other.isBeginning {
			if one.isBeginning {
				return -1
			}
			return 1
		}
		return compareHearings(now)(one.Hearings[0], other.Hearings[0])
	})
	answers := make([]SongWithPlaces, 0, mostSongsFound)
	for _, song := range songs[:min(len(songs), mostSongsFound)] {
		slices.SortStableFunc(song.Hearings, compareHearings(now))
		song.Hearings = song.Hearings[:min(len(song.Hearings), mostPlacesPerSong)]
		answers = append(answers, song.SongWithPlaces)
	}
	return answers, nil
}

// withHearing keeps one line per room, also when it plays two recordings of a song.
func withHearing(hearings []Hearing, hearing Hearing) []Hearing {
	for index := range hearings {
		if hearings[index].ShowID == hearing.ShowID {
			if hearing.At.Before(hearings[index].At) {
				hearings[index] = hearing
			}
			return hearings
		}
	}
	return append(hearings, hearing)
}

// compareHearings puts what is sung now first. Among those, nothing says which is
// better, so they keep their order.
func compareHearings(now time.Time) func(one, other Hearing) int {
	heardAt := func(hearing Hearing) time.Time {
		if hearing.At.Before(now) {
			return now
		}
		return hearing.At
	}
	return func(one, other Hearing) int { return heardAt(one).Compare(heardAt(other)) }
}
