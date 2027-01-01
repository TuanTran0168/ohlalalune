package musicproviders

import (
	"context"
	"net/url"
	"regexp"
	"slices"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

var (
	vimeoHosts = hosts{"vimeo.com", "player.vimeo.com"}
	vimeoVideo = regexp.MustCompile(`^\d{1,12}$`)
)

type vimeo struct{ oEmbed }

func (vimeo) Recognises(address *url.URL) bool { return vimeoHosts.have(address) }

func (vimeo vimeo) Describe(ctx context.Context, address *url.URL) (application.LinkedTrack, error) {
	// The number comes last, also behind a channel or a group.
	parts := partsOf(address)
	index := slices.IndexFunc(parts, vimeoVideo.MatchString)
	if index < 0 {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	answer, err := vimeo.ask(ctx, "https://vimeo.com/"+parts[index])
	if err != nil {
		return application.LinkedTrack{}, err
	}
	return application.LinkedTrack{
		Provider: "vimeo", Source: show.Source{Kind: show.SourceEmbedded, Provider: "vimeo", TrackID: parts[index]},
		Title: answer.Title, Artist: answer.AuthorName, Duration: answer.duration(),
	}, nil
}
