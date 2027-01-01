package musicproviders

import (
	"context"
	"net/url"
	"regexp"
	"slices"
	"strings"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

// spotify forbids playing one song to several people at once:
// https://developer.spotify.com/policy. It does tell the title.
type spotify struct{ oEmbed }

var (
	spotifyHosts = hosts{"open.spotify.com"}
	spotifyTrack = regexp.MustCompile(`^[A-Za-z0-9]{22}$`)
)

func (spotify) Recognises(address *url.URL) bool { return spotifyHosts.have(address) }

func (spotify spotify) Describe(ctx context.Context, address *url.URL) (application.LinkedTrack, error) {
	// An address may have the language in front, as in /intl-vi/track/abc.
	parts := partsOf(address)
	index := slices.Index(parts, "track")
	if index < 0 || index+1 >= len(parts) || !spotifyTrack.MatchString(parts[index+1]) {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	answer, err := spotify.ask(ctx, "https://open.spotify.com/track/"+parts[index+1])
	if err != nil {
		return application.LinkedTrack{}, err
	}
	return application.LinkedTrack{Provider: "spotify", Title: answer.Title, Artist: answer.AuthorName}, nil
}

// readable is a place without a player that a page may steer. Its addresses say
// what the song is called, so the guest can be helped to find it elsewhere.
type readable struct {
	key     string
	hosts   hosts
	titleIn func(parts []string) string
}

func (readable readable) Recognises(address *url.URL) bool { return readable.hosts.have(address) }

func (readable readable) Describe(_ context.Context, address *url.URL) (application.LinkedTrack, error) {
	title := readable.titleIn(partsOf(address))
	if title == "" {
		return application.LinkedTrack{}, application.ErrUnknownLink
	}
	return application.LinkedTrack{Provider: readable.key, Title: title}, nil
}

// afterWord reads /bai-hat/Ten-Bai-Hat/ID.html and /bai-hat/ten-bai-hat.ID.html.
func afterWord(words ...string) func(parts []string) string {
	return func(parts []string) string {
		index := slices.IndexFunc(parts, func(part string) bool { return slices.Contains(words, part) })
		if index < 0 || index+1 >= len(parts) {
			return ""
		}
		name, _, _ := strings.Cut(parts[index+1], ".")
		return strings.Join(strings.FieldsFunc(name, func(character rune) bool { return character == '-' || character == '_' }), " ")
	}
}
