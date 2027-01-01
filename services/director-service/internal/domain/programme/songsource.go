package programme

import (
	"errors"
	"fmt"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	shortestLinkedSong = 10 * time.Second
	longestLinkedSong  = 20 * time.Minute
	// The band repeats a tune until its time is over.
	shortestHouseSong = time.Minute
	longestHouseSong  = 10 * time.Minute
)

// songSource is one way in which a person can choose a song.
type songSource interface {
	// key names what was chosen from this source, and is empty when nothing was.
	key(song DraftSong) string
	perform(song DraftSong, recordings map[string]recording.Recording) (show.Performance, error)
}

// songSources are all of them. A new one is one more entry and its field in DraftSong.
var songSources = []songSource{fromRecording{}, fromHouseBand{}, fromYouTube{}, fromElsewhere{}}

var errOneSource = errors.New("it needs exactly one of a recording, an arrangement, a video and a track")

func (song DraftSong) source() (songSource, error) {
	var chosen songSource
	for _, source := range songSources {
		if source.key(song) == "" {
			continue
		}
		if chosen != nil {
			return nil, errOneSource
		}
		chosen = source
	}
	if chosen == nil {
		return nil, errOneSource
	}
	return chosen, nil
}

func (song DraftSong) performance(recordings map[string]recording.Recording) (show.Performance, error) {
	source, err := song.source()
	if err != nil {
		return show.Performance{}, err
	}
	return source.perform(song, recordings)
}

type fromRecording struct{}

func (fromRecording) key(song DraftSong) string { return song.RecordingID }

func (fromRecording) perform(song DraftSong, recordings map[string]recording.Recording) (show.Performance, error) {
	chosen, exists := recordings[song.RecordingID]
	if !exists || chosen.Status != recording.Ready {
		return show.Performance{}, recording.ErrNotReady
	}
	performance := show.Performance{
		Title: chosen.Title, Artist: chosen.Artist, Singer: song.Singer, Genre: song.Genre, RightsNote: chosen.RightsNote, Duration: chosen.Published.Duration,
		Source: show.Source{Kind: show.SourceLicensedAudio, URL: PublishedURL(chosen.Published.PlayableKey), VoiceTrackURL: PublishedURL(chosen.Published.VoiceTrackKey)},
	}
	if chosen.Published.Kind == recording.Video {
		performance.Source.Kind = show.SourceLicensedVideo
	}
	return performance, nil
}

type fromHouseBand struct{}

func (fromHouseBand) key(song DraftSong) string { return song.ArrangementKey }

func (fromHouseBand) perform(song DraftSong, _ map[string]recording.Recording) (show.Performance, error) {
	tune, isKnown := show.FindHouseTune(song.ArrangementKey)
	if !isKnown {
		return show.Performance{}, fmt.Errorf("the band does not know %q", song.ArrangementKey)
	}
	beatsPerMinute, err := tune.At(song.Tempo)
	if err != nil {
		return show.Performance{}, err
	}
	duration := song.Duration
	if duration == 0 {
		duration = houseSongLength
	}
	if duration < shortestHouseSong || duration > longestHouseSong {
		return show.Performance{}, fmt.Errorf("a tune of the band lasts from %s to %s", shortestHouseSong, longestHouseSong)
	}
	return show.Performance{
		Title: song.Title, Artist: song.Artist, Singer: song.Singer, Genre: tune.GenreOr(song.Genre), Duration: duration, BeatsPerMinute: beatsPerMinute,
		Source: show.Source{Kind: show.SourceSynthesized, ArrangementKey: song.ArrangementKey},
	}, nil
}

type fromYouTube struct{}

func (fromYouTube) key(song DraftSong) string { return song.VideoID }

func (fromYouTube) perform(song DraftSong, _ map[string]recording.Recording) (show.Performance, error) {
	return song.linkedTo(show.Source{Kind: show.SourceYouTube, VideoID: song.VideoID})
}

// fromElsewhere is every other place whose player a page can steer.
type fromElsewhere struct{}

func (fromElsewhere) key(song DraftSong) string {
	if song.Provider == "" && song.TrackID == "" {
		return ""
	}
	return song.Provider + ":" + song.TrackID
}

func (fromElsewhere) perform(song DraftSong, _ map[string]recording.Recording) (show.Performance, error) {
	return song.linkedTo(show.Source{Kind: show.SourceEmbedded, Provider: song.Provider, TrackID: song.TrackID})
}

// linkedTo takes the length from the person who chose the song, because only the
// player knows it. A broadcast that is still going on has none.
func (song DraftSong) linkedTo(source show.Source) (show.Performance, error) {
	if song.Duration < shortestLinkedSong || song.Duration > longestLinkedSong {
		return show.Performance{}, fmt.Errorf("a linked song lasts from %s to %s", shortestLinkedSong, longestLinkedSong)
	}
	if strings.TrimSpace(song.Title) == "" || strings.TrimSpace(song.Artist) == "" {
		return show.Performance{}, errors.New("a linked song needs its title and whose it is")
	}
	performance := show.Performance{Title: song.Title, Artist: song.Artist, Singer: song.Singer, Genre: song.Genre, Duration: song.Duration, Source: source}
	return performance, performance.Validate()
}
