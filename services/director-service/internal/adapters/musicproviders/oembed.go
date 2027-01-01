package musicproviders

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

const maximumAnswerBytes = 64 << 10

// oEmbed asks a provider what one of its own addresses is: https://oembed.com.
// The endpoint is ours, and the address is rebuilt from what was recognised in
// it, so nobody can make the house call a place of their choice.
type oEmbed struct {
	client   *http.Client
	endpoint string
}

type embedAnswer struct {
	Title           string  `json:"title"`
	AuthorName      string  `json:"author_name"`
	DurationSeconds float64 `json:"duration"`
	HTML            string  `json:"html"`
}

func (answer embedAnswer) duration() time.Duration {
	return time.Duration(answer.DurationSeconds) * time.Second
}

func (oEmbed oEmbed) ask(ctx context.Context, address string) (embedAnswer, error) {
	question := oEmbed.endpoint + "?" + url.Values{"format": {"json"}, "url": {address}}.Encode()
	request, err := http.NewRequestWithContext(ctx, http.MethodGet, question, nil)
	if err != nil {
		return embedAnswer{}, err
	}
	response, err := oEmbed.client.Do(request)
	if err != nil {
		if ctx.Err() != nil {
			return embedAnswer{}, ctx.Err()
		}
		return embedAnswer{}, application.ErrProviderSilent
	}
	defer func() { _ = response.Body.Close() }()
	switch {
	case response.StatusCode == http.StatusTooManyRequests || response.StatusCode >= http.StatusInternalServerError:
		return embedAnswer{}, application.ErrProviderSilent
	case response.StatusCode != http.StatusOK: // private, removed, or not allowed on other pages
		return embedAnswer{}, application.ErrTrackNotFound
	}
	var answer embedAnswer
	if err := json.NewDecoder(io.LimitReader(response.Body, maximumAnswerBytes)).Decode(&answer); err != nil {
		return embedAnswer{}, application.ErrProviderSilent
	}
	if strings.TrimSpace(answer.Title) == "" {
		return embedAnswer{}, application.ErrTrackNotFound
	}
	return answer, nil
}

func withoutWWW(host string) string { return strings.TrimPrefix(strings.ToLower(host), "www.") }

func partsOf(address *url.URL) []string {
	return strings.FieldsFunc(address.Path, func(character rune) bool { return character == '/' })
}
