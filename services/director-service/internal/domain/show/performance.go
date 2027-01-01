package show

import (
	"errors"
	"fmt"
	"net/url"
	"regexp"
	"slices"
	"strings"
	"time"
)

type StagingMode string

const (
	StagingBigScreen          StagingMode = "big_screen"
	StagingSingerBesideScreen StagingMode = "singer_beside_screen"
	StagingSingerSolo         StagingMode = "singer_solo"
	StagingBlendedVideo       StagingMode = "blended_video"
	StagingBandInterlude      StagingMode = "band_interlude"
)

type SourceKind string

const (
	SourceYouTube       SourceKind = "youtube"
	SourceLicensedAudio SourceKind = "licensed_audio"
	SourceLicensedVideo SourceKind = "licensed_video"
	SourceSynthesized   SourceKind = "synthesized"
	// SourceEmbedded plays in the player of the place it comes from, like YouTube.
	SourceEmbedded SourceKind = "embedded"
)

// PlayersOfOthers are the kinds that play in somebody else's player. Their owners
// do not let a house charge for it, so an evening with one of them is free.
var PlayersOfOthers = []SourceKind{SourceYouTube, SourceEmbedded}

func (kind SourceKind) IsPlayerOfOthers() bool { return slices.Contains(PlayersOfOthers, kind) }

type Performance struct {
	Title          string
	Artist         string
	Singer         Singer
	Costume        string // empty when the singer wears what belongs to the evening
	Genre          Genre  // empty when nobody chose one
	Source         Source
	Duration       time.Duration
	BeatsPerMinute int
	Lighting       []LightingCue
	RightsNote     string
}

// KindOfMusic is what somebody chose, or else what everybody knows about a tune
// of the house. A room that was opened before there were kinds of music has the
// second only, and must still be found.
func (performance Performance) KindOfMusic() Genre {
	tune, _ := FindHouseTune(performance.Source.ArrangementKey)
	return tune.GenreOr(performance.Genre)
}

type Source struct {
	Kind           SourceKind
	VideoID        string
	StartAt        time.Duration
	URL            string
	VoiceTrackURL  string
	ArrangementKey string
	Provider       string
	TrackID        string
}

// SongKey names a song wherever it is played: in another evening, or in a room
// that is open around the clock. The title is not enough, because two recordings
// may share one.
func (source Source) SongKey() string {
	switch source.Kind {
	case SourceYouTube:
		return fmt.Sprintf("%s:%s:%d", source.Kind, source.VideoID, source.StartAt.Milliseconds())
	case SourceSynthesized:
		return fmt.Sprintf("%s:%s", source.Kind, source.ArrangementKey)
	case SourceEmbedded:
		return fmt.Sprintf("%s:%s", source.Provider, source.TrackID)
	default:
		return fmt.Sprintf("%s:%s", source.Kind, source.URL)
	}
}

type LightingCue struct {
	At        time.Duration
	Colors    [2]string
	Intensity float64
	Pulse     time.Duration
}

type Scene struct {
	// BandKey is empty where the usual band of the scenery plays.
	BandKey          string
	WeatherKind      string
	WeatherIntensity float64
	MoonPhase        float64
	MoonAltitude     float64
	CostumeKey       string
	FlowerKey        string
	AmbienceKey      string
	AccentColor      string
	CrowdSeed        int64
}

// SourcePolicy is what each kind of source allows. YouTube forbids separating
// sound from picture and drawing over the player, which is why it can neither
// back a lone 2D singer nor be blended into the room.
type SourcePolicy interface {
	Validate(source Source) error
	Stagings() []StagingMode
}

var sourcePolicies = map[SourceKind]SourcePolicy{
	SourceYouTube:       youTubePolicy{},
	SourceLicensedAudio: licensedAudioPolicy{},
	SourceLicensedVideo: licensedVideoPolicy{},
	SourceSynthesized:   synthesizedPolicy{},
	SourceEmbedded:      embeddedPolicy{},
}

var (
	ErrUnknownSource      = errors.New("unknown kind of source")
	ErrStagingNotAllowed  = errors.New("this source may not be staged that way")
	ErrRightsNoteRequired = errors.New("a licensed recording needs a rights note")
)

func PolicyFor(kind SourceKind) (SourcePolicy, error) {
	policy, known := sourcePolicies[kind]
	if !known {
		return nil, fmt.Errorf("%w: %q", ErrUnknownSource, kind)
	}
	return policy, nil
}

func (performance Performance) Validate() error {
	policy, err := PolicyFor(performance.Source.Kind)
	if err != nil {
		return err
	}
	isLicensed := performance.Source.Kind == SourceLicensedAudio || performance.Source.Kind == SourceLicensedVideo
	if isLicensed && strings.TrimSpace(performance.RightsNote) == "" {
		return ErrRightsNoteRequired
	}
	return policy.Validate(performance.Source)
}

func (performance Performance) CheckStaging(staging StagingMode) error {
	policy, err := PolicyFor(performance.Source.Kind)
	if err != nil {
		return err
	}
	if !slices.Contains(policy.Stagings(), staging) {
		return fmt.Errorf("%w: %s with %s", ErrStagingNotAllowed, performance.Source.Kind, staging)
	}
	return nil
}

// PreferredStaging keeps the wanted staging when the source allows it.
func (performance Performance) PreferredStaging(wanted StagingMode) StagingMode {
	policy, err := PolicyFor(performance.Source.Kind)
	if err != nil || slices.Contains(policy.Stagings(), wanted) {
		return wanted
	}
	return policy.Stagings()[0]
}

type youTubePolicy struct{}

var youTubeVideoID = regexp.MustCompile(`^[A-Za-z0-9_-]{6,20}$`)

func (youTubePolicy) Validate(source Source) error {
	if !youTubeVideoID.MatchString(source.VideoID) {
		return fmt.Errorf("%q is not a YouTube video id", source.VideoID)
	}
	return nil
}
func (youTubePolicy) Stagings() []StagingMode {
	return []StagingMode{StagingBigScreen, StagingSingerBesideScreen}
}

// EmbeddedProviders have a player that a page can steer. YouTube is not among
// them, because it came first and has a kind of its own.
var EmbeddedProviders = []string{"soundcloud", "vimeo"}

var embeddedTrackID = regexp.MustCompile(`^[A-Za-z0-9_-]{1,64}$`)

// embeddedPolicy treats every player of somebody else as YouTube wants its own
// to be treated: whole, visible, and with nothing over it.
type embeddedPolicy struct{}

func (embeddedPolicy) Validate(source Source) error {
	if !slices.Contains(EmbeddedProviders, source.Provider) {
		return fmt.Errorf("nobody can play music from %q", source.Provider)
	}
	if !embeddedTrackID.MatchString(source.TrackID) {
		return fmt.Errorf("%q is not a track", source.TrackID)
	}
	return nil
}
func (embeddedPolicy) Stagings() []StagingMode { return youTubePolicy{}.Stagings() }

type licensedAudioPolicy struct{}

func (licensedAudioPolicy) Validate(source Source) error { return validateMediaURL(source.URL) }
func (licensedAudioPolicy) Stagings() []StagingMode      { return []StagingMode{StagingSingerSolo} }

type licensedVideoPolicy struct{}

func (licensedVideoPolicy) Validate(source Source) error { return validateMediaURL(source.URL) }
func (licensedVideoPolicy) Stagings() []StagingMode {
	return []StagingMode{StagingBigScreen, StagingSingerBesideScreen, StagingBlendedVideo}
}

type synthesizedPolicy struct{}

func (synthesizedPolicy) Validate(source Source) error {
	if _, isKnown := FindHouseTune(source.ArrangementKey); !isKnown {
		return fmt.Errorf("unknown arrangement %q", source.ArrangementKey)
	}
	return nil
}
func (synthesizedPolicy) Stagings() []StagingMode { return []StagingMode{StagingSingerSolo} }

// Media is served from this site or over HTTPS, never from a plain HTTP host.
func validateMediaURL(address string) error {
	parsed, err := url.Parse(address)
	if err != nil || address == "" {
		return fmt.Errorf("%q is not a media address", address)
	}
	isLocalPath := parsed.Scheme == "" && parsed.Host == "" && strings.HasPrefix(parsed.Path, "/")
	if parsed.Scheme != "https" && !isLocalPath {
		return fmt.Errorf("%q must use https or a path on this site", address)
	}
	return nil
}
