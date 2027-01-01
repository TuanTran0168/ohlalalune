package musicproviders

import (
	"context"
	"net/url"
	"regexp"
	"strings"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	soundCloudHost = "soundcloud.com"
	// soundCloudShortHost is what the phone app copies. SoundCloud resolves it itself.
	soundCloudShortHost = "on.soundcloud.com"
)

var (
	soundCloudHosts = hosts{soundCloudHost, "m.soundcloud.com", soundCloudShortHost}
	// soundCloudTrack is in the address of the player. A playlist has none.
	soundCloudTrack = regexp.MustCompile(`api\.soundcloud\.com/tracks/(?:soundcloud:tracks:)?(\d+)`)
)

type soundCloud struct{ oEmbed }

func (soundCloud) Recognises(address *url.URL) bool { return soundCloudHosts.have(address) }

func (soundCloud soundCloud) Describe(ctx context.Context, address *url.URL) (application.LinkedTrack, error) {
	host, parts := soundCloudHost, partsOf(address)
	isShort := withoutWWW(address.Hostname()) == soundCloudShortHost
	if isShort {
		host = soundCloudShortHost
	}
	if len(parts) == 0 || (!isShort && len(parts) < 2) {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	answer, err := soundCloud.ask(ctx, "https://"+host+"/"+strings.Join(parts, "/"))
	if err != nil {
		return application.LinkedTrack{}, err
	}
	player, err := url.QueryUnescape(answer.HTML)
	if err != nil {
		return application.LinkedTrack{}, application.ErrProviderSilent
	}
	track := soundCloudTrack.FindStringSubmatch(player)
	if track == nil {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	return application.LinkedTrack{
		Provider: "soundcloud", Source: show.Source{Kind: show.SourceEmbedded, Provider: "soundcloud", TrackID: track[1]},
		Title: strings.TrimSuffix(answer.Title, " by "+answer.AuthorName), Artist: answer.AuthorName,
	}, nil
}
