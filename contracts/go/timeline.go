// Package contracts mirrors contracts/schemas for Go. The JSON Schemas are the
// source of truth; the tests in this package prove that these types read and
// write every published fixture without losing or inventing a field.
package contracts

type ShowStatus string

const (
	ShowStatusScheduled ShowStatus = "scheduled"
	ShowStatusFinished  ShowStatus = "finished"
	ShowStatusCancelled ShowStatus = "cancelled"
)

type ShowMode string

const (
	ShowModeOnce ShowMode = "once"
	ShowModeLoop ShowMode = "loop"
)

type Timeline struct {
	ShowID                    string                 `json:"showId"`
	Revision                  int64                  `json:"revision"`
	Title                     string                 `json:"title"`
	Status                    ShowStatus             `json:"status"`
	Mode                      ShowMode               `json:"mode"`
	SceneryKeys               []string               `json:"sceneryKeys"`
	Scenes                    map[string]Scene       `json:"scenes"`
	DayParts                  []DayPart              `json:"dayParts,omitempty"`
	DoorsOpenAtMilliseconds   int64                  `json:"doorsOpenAtMilliseconds"`
	StartsAtMilliseconds      int64                  `json:"startsAtMilliseconds"`
	TotalDurationMilliseconds int64                  `json:"totalDurationMilliseconds"`
	Segments                  []Segment              `json:"segments"`
	Performances              map[string]Performance `json:"performances"`
}

// DayPart is a stretch of a round that lasts one day. The last one that began
// decides the theme and the scenery, instead of SceneryKeys.
type DayPart struct {
	OffsetMilliseconds int64  `json:"offsetMilliseconds"`
	Theme              string `json:"theme"`
	SceneryKey         string `json:"sceneryKey"`
}

type Segment struct {
	ID                   string `json:"id"`
	Kind                 string `json:"kind"`
	OffsetMilliseconds   int64  `json:"offsetMilliseconds"`
	DurationMilliseconds int64  `json:"durationMilliseconds"`
	PerformanceID        string `json:"performanceId,omitempty"`
	StagingMode          string `json:"stagingMode,omitempty"`
	SingerKey            string `json:"singerKey,omitempty"`
	CostumeKey           string `json:"costumeKey,omitempty"`
	IsRequestSlot        bool   `json:"isRequestSlot,omitempty"`
	Caption              string `json:"caption,omitempty"`
	// EncoreShare is which part of the room has to ask for one more song.
	EncoreShare float64 `json:"encoreShare,omitempty"`
	// RequestID names the wish of a guest for which a music room plays this.
	RequestID string `json:"requestId,omitempty"`
}

type Performance struct {
	Title               string        `json:"title"`
	Artist              string        `json:"artist"`
	SingerKey           string        `json:"singerKey,omitempty"`
	CostumeKey          string        `json:"costumeKey,omitempty"`
	GenreKey            string        `json:"genreKey,omitempty"`
	Source              Source        `json:"source"`
	BeatsPerMinute      int           `json:"beatsPerMinute"`
	FallbackStagingMode string        `json:"fallbackStagingMode"`
	Lighting            []LightingCue `json:"lighting"`
}

const (
	SourceKindYouTube       = "youtube"
	SourceKindLicensedAudio = "licensed_audio"
	SourceKindLicensedVideo = "licensed_video"
	SourceKindSynthesized   = "synthesized"
	SourceKindEmbedded      = "embedded"
)

// Source is a tagged union: Kind decides which of the other fields are present.
type Source struct {
	Kind              string `json:"kind"`
	VideoID           string `json:"videoId,omitempty"`
	StartMilliseconds *int64 `json:"startMilliseconds,omitempty"`
	URL               string `json:"url,omitempty"`
	VoiceTrackURL     string `json:"voiceTrackUrl,omitempty"`
	ArrangementKey    string `json:"arrangementKey,omitempty"`
	Provider          string `json:"provider,omitempty"`
	TrackID           string `json:"trackId,omitempty"`
}

type LightingCue struct {
	AtMilliseconds    int64     `json:"atMilliseconds"`
	Colors            [2]string `json:"colors"`
	Intensity         float64   `json:"intensity"`
	PulseMilliseconds int64     `json:"pulseMilliseconds"`
}

type Scene struct {
	Weather     Weather `json:"weather"`
	Moon        Moon    `json:"moon"`
	BandKey     string  `json:"bandKey,omitempty"`
	CostumeKey  string  `json:"costumeKey"`
	FlowerKey   string  `json:"flowerKey"`
	AmbienceKey string  `json:"ambienceKey"`
	AccentColor string  `json:"accentColor"`
	CrowdSeed   int64   `json:"crowdSeed"`
}

type Weather struct {
	Kind      string  `json:"kind"`
	Intensity float64 `json:"intensity"`
}

type Moon struct {
	Phase    float64 `json:"phase"`
	Altitude float64 `json:"altitude"`
}

// StageCue is what a browser follows. Order is [revision, loop, segment], and a
// cue may only replace one whose order is not greater than its own.
type StageCue struct {
	Order      [3]int64    `json:"order"`
	SceneryKey string      `json:"sceneryKey"`
	Theme      string      `json:"theme,omitempty"`
	Current    CueSegment  `json:"current"`
	Next       *CueSegment `json:"next,omitempty"`
}

type CueSegment struct {
	SegmentID            string  `json:"segmentId"`
	Kind                 string  `json:"kind"`
	StartsAtMilliseconds int64   `json:"startsAtMilliseconds"`
	EndsAtMilliseconds   *int64  `json:"endsAtMilliseconds,omitempty"`
	PerformanceID        string  `json:"performanceId,omitempty"`
	StagingMode          string  `json:"stagingMode,omitempty"`
	SingerKey            string  `json:"singerKey,omitempty"`
	CostumeKey           string  `json:"costumeKey,omitempty"`
	Caption              string  `json:"caption,omitempty"`
	EncoreShare          float64 `json:"encoreShare,omitempty"`
}

type StageContent struct {
	ShowID       string                 `json:"showId"`
	Title        string                 `json:"title"`
	Mode         ShowMode               `json:"mode"`
	Scenes       map[string]Scene       `json:"scenes"`
	Performances map[string]Performance `json:"performances"`
}
