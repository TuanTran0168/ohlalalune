package musicproviders

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/url"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

// answering stands for every provider, and remembers what it was asked.
type answering struct {
	status int
	body   string
	asked  []string
}

func (answering *answering) RoundTrip(request *http.Request) (*http.Response, error) {
	answering.asked = append(answering.asked, request.URL.String())
	return &http.Response{StatusCode: answering.status, Body: io.NopCloser(strings.NewReader(answering.body)), Header: http.Header{}, Request: request}, nil
}

func describe(t *testing.T, transport http.RoundTripper, link string) (application.LinkedTrack, error) {
	t.Helper()
	address, err := url.Parse(link)
	if err != nil {
		t.Fatal(err)
	}
	for _, plugin := range plugins(&http.Client{Transport: transport}) {
		if plugin.provider.Recognises(address) {
			track, err := plugin.provider.Describe(t.Context(), address)
			if err == nil && track.Provider != plugin.key {
				t.Errorf("%s calls itself %q", plugin.key, track.Provider)
			}
			return track, err
		}
	}
	return application.LinkedTrack{}, application.ErrUnknownLink
}

func TestEveryWayToWriteALink(t *testing.T) {
	youTubeAnswer := `{"title":"Chưa bao giờ","author_name":"Kênh"}`
	soundCloudAnswer := `{"version":1.0,"title":"Flickermood by Forss","author_name":"Forss","html":"<iframe width=\"100%\" height=\"400\" scrolling=\"no\" src=\"https://w.soundcloud.com/player/?visual=true&url=https%3A%2F%2Fapi.soundcloud.com%2Ftracks%2F293&show_artwork=true\"></iframe>"}`
	video := application.LinkedTrack{Provider: "youtube", Source: show.Source{Kind: show.SourceYouTube, VideoID: "abc-DEF_123"}, Title: "Chưa bao giờ", Artist: "Kênh"}
	sound := application.LinkedTrack{Provider: "soundcloud", Source: show.Source{Kind: show.SourceEmbedded, Provider: "soundcloud", TrackID: "293"}, Title: "Flickermood", Artist: "Forss"}
	for _, example := range []struct {
		link, answer string
		want         application.LinkedTrack
		asks         string
	}{
		{"https://www.youtube.com/watch?v=abc-DEF_123&list=x&t=9", youTubeAnswer, video, "https://www.youtube.com/watch?v=abc-DEF_123"},
		{"https://youtu.be/abc-DEF_123?si=tracking", youTubeAnswer, video, "https://www.youtube.com/watch?v=abc-DEF_123"},
		{"https://music.youtube.com/watch?v=abc-DEF_123", youTubeAnswer, video, "https://www.youtube.com/watch?v=abc-DEF_123"},
		{"https://youtube.com/shorts/abc-DEF_123", youTubeAnswer, video, "https://www.youtube.com/watch?v=abc-DEF_123"},
		{"https://soundcloud.com/forss/flickermood?utm_source=x", soundCloudAnswer, sound, "https://soundcloud.com/forss/flickermood"},
		{"https://on.soundcloud.com/AbCdE", soundCloudAnswer, sound, "https://on.soundcloud.com/AbCdE"},
		{
			"https://vimeo.com/channels/staffpicks/76979871", `{"title":"A film","author_name":"Somebody","duration":62}`,
			application.LinkedTrack{Provider: "vimeo", Source: show.Source{Kind: show.SourceEmbedded, Provider: "vimeo", TrackID: "76979871"}, Title: "A film", Artist: "Somebody", Duration: 62 * time.Second},
			"https://vimeo.com/76979871",
		},
		{
			"https://open.spotify.com/intl-vi/track/4cOdK2wGLETKBW3PvgPWqT?si=1", `{"title":"Never"}`,
			application.LinkedTrack{Provider: "spotify", Title: "Never"}, "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
		},
		{"https://zingmp3.vn/bai-hat/Chua-Bao-Gio-Trung-Quan/ZW6ABC.html", "", application.LinkedTrack{Provider: "zing_mp3", Title: "Chua Bao Gio Trung Quan"}, ""},
		{"https://www.nhaccuatui.com/bai-hat/chua-bao-gio-trung-quan.AbC123.html", "", application.LinkedTrack{Provider: "nhaccuatui", Title: "chua bao gio trung quan"}, ""},
		{"https://music.apple.com/vn/album/chua-bao-gio/123?i=456", "", application.LinkedTrack{Provider: "apple_music", Title: "chua bao gio"}, ""},
	} {
		transport := &answering{status: http.StatusOK, body: example.answer}
		track, err := describe(t, transport, example.link)
		if err != nil || track != example.want {
			t.Errorf("%s is %+v (%v), want %+v", example.link, track, err, example.want)
		}
		asked := []string{}
		for _, question := range transport.asked {
			address, _ := url.Parse(question)
			asked = append(asked, address.Query().Get("url"))
		}
		if example.asks == "" && len(asked) > 0 || example.asks != "" && !slices.Equal(asked, []string{example.asks}) {
			t.Errorf("%s: asked about %v, want %q", example.link, asked, example.asks)
		}
	}
}

func TestLinksThatLeadNowhere(t *testing.T) {
	playlist := `{"title":"A list","author_name":"x","html":"<iframe width=\"100%\" src=\"https://w.soundcloud.com/player/?url=https%3A%2F%2Fapi.soundcloud.com%2Fplaylists%2F7\">"}`
	for link, want := range map[string]error{
		"https://www.youtube.com/@somebody":              application.ErrUnknownLink,
		"https://www.youtube.com/watch?v=short":          application.ErrUnknownLink,
		"https://youtube.com.evil.example/watch?v=12345": application.ErrUnknownLink,
		"https://soundcloud.com/forss":                   application.ErrUnknownLink,
		"https://soundcloud.com/forss/sets/soulhack":     application.ErrUnknownLink,
		"https://open.spotify.com/album/4cOdK2wGLETKBW3": application.ErrUnknownLink,
		"https://zingmp3.vn/top100":                      application.ErrUnknownLink,
		"https://files.example.org/song.mp3":             application.ErrUnknownLink,
		"http://169.254.169.254/latest/meta-data":        application.ErrUnknownLink,
	} {
		if _, err := describe(t, &answering{status: http.StatusOK, body: playlist}, link); !errors.Is(err, want) {
			t.Errorf("%s: %v, want %v", link, err, want)
		}
	}
}

type broken struct{}

func (broken) RoundTrip(*http.Request) (*http.Response, error) { return nil, errors.New("no network") }

func TestWhatAProviderAnswersWhenItDoesNotHelp(t *testing.T) {
	const link = "https://youtu.be/abc-DEF_123"
	for _, example := range []struct {
		transport http.RoundTripper
		want      error
	}{
		{&answering{status: http.StatusNotFound}, application.ErrTrackNotFound},
		{&answering{status: http.StatusUnauthorized}, application.ErrTrackNotFound},
		{&answering{status: http.StatusFound}, application.ErrTrackNotFound},
		{&answering{status: http.StatusTooManyRequests}, application.ErrProviderSilent},
		{&answering{status: http.StatusBadGateway}, application.ErrProviderSilent},
		{&answering{status: http.StatusOK, body: "<html>"}, application.ErrProviderSilent},
		{&answering{status: http.StatusOK, body: `{"title":"` + strings.Repeat("x", maximumAnswerBytes) + `"}`}, application.ErrProviderSilent},
		{broken{}, application.ErrProviderSilent},
	} {
		if _, err := describe(t, example.transport, link); !errors.Is(err, example.want) {
			t.Errorf("%+v: %v, want %v", example.transport, err, example.want)
		}
	}
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	address, _ := url.Parse(link)
	if _, err := (youTube{oEmbed{&http.Client{Transport: broken{}}, "https://www.youtube.com/oembed"}}).Describe(ctx, address); !errors.Is(err, context.Canceled) {
		t.Errorf("a guest who left is not a broken provider: %v", err)
	}
}

func TestTheProvidersAreThoseOfTheContracts(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/music-providers.json")
	if err != nil {
		t.Fatal(err)
	}
	var catalogue struct {
		MusicProviders []struct {
			Key        string
			IsPlayable bool
		}
	}
	if err := json.Unmarshal(body, &catalogue); err != nil {
		t.Fatal(err)
	}
	keys, embedded := []string{}, []string{}
	for _, provider := range catalogue.MusicProviders {
		keys = append(keys, provider.Key)
		if provider.IsPlayable && provider.Key != "youtube" {
			embedded = append(embedded, provider.Key)
		}
	}
	if !slices.Equal(keys, Keys()) {
		t.Errorf("the contracts have %v, the Director has %v", keys, Keys())
	}
	if !slices.Equal(embedded, show.EmbeddedProviders) {
		t.Errorf("the contracts let %v play, the domain %v", embedded, show.EmbeddedProviders)
	}
}

func TestAnOperatorCanChooseTheProviders(t *testing.T) {
	if all, err := New(nil); err != nil || len(all) != len(Keys()) {
		t.Errorf("%d providers, %v", len(all), err)
	}
	if some, err := New([]string{"vimeo"}); err != nil || len(some) != 1 {
		t.Errorf("%d providers, %v", len(some), err)
	}
	if _, err := New([]string{"napster"}); err == nil {
		t.Error("a name that means nothing must be noticed at the start")
	}
}

func TestOnlyPlainAddressesAreLinks(t *testing.T) {
	for _, link := range []string{"https://youtu.be/abc", "youtu.be/abc", "  http://vimeo.com/1 "} {
		if address, err := parse(link); err != nil || address.Host == "" {
			t.Errorf("%q: %v", link, err)
		}
	}
	for _, link := range []string{"", "ftp://youtube.com/x", "javascript://youtube.com/%0aalert(1)", "https://user:secret@youtube.com/watch", "https://youtube.com:8080/watch", "https://[broken"} {
		if _, err := parse(link); !errors.Is(err, application.ErrUnknownLink) {
			t.Errorf("%q: %v", link, err)
		}
	}
}
