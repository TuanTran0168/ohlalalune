// Package musicproviders knows the places that guests copy links from. Each of
// them is one entry in the list below, and nothing else in the Director knows
// their names.
package musicproviders

import (
	"context"
	"fmt"
	"net/http"
	"net/url"
	"slices"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

const (
	askLimit     = 3 * time.Second
	longestLink  = 500
	secureScheme = "https"
	plainScheme  = "http"
)

// MusicProvider is one place with music. A new one is one more implementation:
// neither the queue nor the running order knows where a song comes from.
type MusicProvider interface {
	Recognises(address *url.URL) bool
	// Describe asks the provider about the song in the address, and never opens
	// the address itself.
	Describe(ctx context.Context, address *url.URL) (application.LinkedTrack, error)
}

// Registry finds the provider of a link.
type Registry []MusicProvider

func (registry Registry) Read(ctx context.Context, link string) (application.LinkedTrack, error) {
	address, err := parse(link)
	if err != nil {
		return application.LinkedTrack{}, err
	}
	for _, provider := range registry {
		if provider.Recognises(address) {
			return provider.Describe(ctx, address)
		}
	}
	return application.LinkedTrack{}, application.ErrUnknownLink
}

// parse accepts what people copy, also without the scheme in front.
func parse(link string) (*url.URL, error) {
	link = strings.TrimSpace(link)
	if link == "" || len(link) > longestLink {
		return nil, application.ErrUnknownLink
	}
	if !strings.Contains(link, "://") {
		link = secureScheme + "://" + link
	}
	address, err := url.Parse(link)
	if err != nil || address.User != nil || address.Port() != "" || (address.Scheme != secureScheme && address.Scheme != plainScheme) {
		return nil, application.ErrUnknownLink
	}
	return address, nil
}

// plugin is a provider under the key it has in contracts/music-providers.json.
type plugin struct {
	key      string
	provider MusicProvider
}

func plugins(client *http.Client) []plugin {
	return []plugin{
		{"youtube", youTube{oEmbed{client, "https://www.youtube.com/oembed"}}},
		{"soundcloud", soundCloud{oEmbed{client, "https://soundcloud.com/oembed"}}},
		{"vimeo", vimeo{oEmbed{client, "https://vimeo.com/api/oembed.json"}}},
		{"spotify", spotify{oEmbed{client, "https://open.spotify.com/oembed"}}},
		{"zing_mp3", readable{"zing_mp3", hosts{"zingmp3.vn", "m.zingmp3.vn", "mp3.zing.vn"}, afterWord("bai-hat", "video-clip", "embed")}},
		{"nhaccuatui", readable{"nhaccuatui", hosts{"nhaccuatui.com", "m.nhaccuatui.com"}, afterWord("bai-hat", "video", "song")}},
		{"apple_music", readable{"apple_music", hosts{"music.apple.com"}, afterWord("song", "album")}},
	}
}

// Keys are all providers that exist.
func Keys() []string {
	keys := []string{}
	for _, plugin := range plugins(nil) {
		keys = append(keys, plugin.key)
	}
	return keys
}

// New returns the chosen providers, or all of them when nobody chose.
func New(chosen []string) (Registry, error) {
	known := plugins(&http.Client{
		Timeout: askLimit,
		// A known place must not lead to an unknown address.
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
	})
	var providers Registry
	for _, plugin := range known {
		if len(chosen) == 0 || slices.Contains(chosen, plugin.key) {
			providers = append(providers, plugin.provider)
		}
	}
	for _, key := range chosen {
		if !slices.Contains(Keys(), key) {
			return nil, fmt.Errorf("MUSIC_PROVIDERS has %q, which is not one of %v", key, Keys())
		}
	}
	return providers, nil
}

type hosts []string

func (hosts hosts) have(address *url.URL) bool {
	return slices.Contains(hosts, withoutWWW(address.Hostname()))
}
