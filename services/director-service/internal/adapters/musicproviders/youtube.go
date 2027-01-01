package musicproviders

import (
	"context"
	"net/url"
	"regexp"
	"slices"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const youTubeShortHost = "youtu.be"

var (
	youTubeHosts = hosts{"youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", youTubeShortHost}
	// youTubePaths are followed by the video, as in /shorts/abc.
	youTubePaths = []string{"shorts", "embed", "live"}
	youTubeVideo = regexp.MustCompile(`^[A-Za-z0-9_-]{11}$`)
)

type youTube struct{ oEmbed }

func (youTube) Recognises(address *url.URL) bool { return youTubeHosts.have(address) }

// Describe cannot tell the length: only YouTube's player knows it.
func (youTube youTube) Describe(ctx context.Context, address *url.URL) (application.LinkedTrack, error) {
	videoID := videoOf(address)
	if !youTubeVideo.MatchString(videoID) {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	answer, err := youTube.ask(ctx, "https://www.youtube.com/watch?v="+videoID)
	if err != nil {
		return application.LinkedTrack{}, err
	}
	return application.LinkedTrack{
		Provider: "youtube", Source: show.Source{Kind: show.SourceYouTube, VideoID: videoID}, Title: answer.Title, Artist: answer.AuthorName,
	}, nil
}

func videoOf(address *url.URL) string {
	parts := partsOf(address)
	switch {
	case len(parts) > 0 && withoutWWW(address.Hostname()) == youTubeShortHost:
		return parts[0]
	case len(parts) > 1 && slices.Contains(youTubePaths, parts[0]):
		return parts[1]
	default:
		return address.Query().Get("v")
	}
}
