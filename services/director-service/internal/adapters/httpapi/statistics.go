package httpapi

import (
	"net/http"
	"strconv"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type gatheringBody struct {
	ListenedMilliseconds int64 `json:"listenedMilliseconds"`
	LargestAudience      int   `json:"largestAudience"`
	ApplauseMilliseconds int64 `json:"applauseMilliseconds"`
	Flowers              int   `json:"flowers"`
	Messages             int   `json:"messages"`
}

func toGatheringBody(gathering application.Gathering) gatheringBody {
	return gatheringBody{gathering.Listened.Milliseconds(), gathering.LargestAudience, gathering.Applause.Milliseconds(), gathering.Flowers, gathering.Messages}
}

type houseTotalsBody struct {
	gatheringBody
	Evenings        int   `json:"evenings"`
	Guests          int   `json:"guests"`
	ReturningGuests int   `json:"returningGuests"`
	TicketsSold     int   `json:"ticketsSold"`
	Points          int64 `json:"points"`
	VND             int64 `json:"vnd"`
}

func toHouseTotalsBody(totals application.HouseTotals) houseTotalsBody {
	return houseTotalsBody{toGatheringBody(totals.Gathering), totals.Evenings, totals.Guests, totals.ReturningGuests, totals.TicketsSold, totals.Points, totals.VND}
}

type dayBody struct {
	DayAtMilliseconds int64 `json:"dayAtMilliseconds"`
	gatheringBody
}

type hourBody struct {
	Weekday         int     `json:"weekday"`
	Hour            int     `json:"hour"`
	AverageAudience float64 `json:"averageAudience"`
}

type rankedSongBody struct {
	SongKey string `json:"songKey"`
	Title   string `json:"title"`
	Artist  string `json:"artist"`
	Shows   int    `json:"shows"`
	LikedBy int    `json:"likedBy"`
	gatheringBody
}

type showStatisticsBody struct {
	ShowID               string      `json:"showId"`
	Title                string      `json:"title"`
	Mode                 show.Mode   `json:"mode"`
	Status               show.Status `json:"status"`
	StartsAtMilliseconds int64       `json:"startsAtMilliseconds"`
	SceneryKey           string      `json:"sceneryKey"`
	Guests               int         `json:"guests"`
	TicketsSold          int         `json:"ticketsSold"`
	gatheringBody
}

func toShowStatisticsBody(item application.ShowStatistics) showStatisticsBody {
	return showStatisticsBody{item.ShowID, item.Title, item.Mode, item.Status, item.StartsAt.UnixMilli(), item.SceneryKey, item.Guests, item.TicketsSold, toGatheringBody(item.Gathering)}
}

func convertAll[From, To any](items []From, convert func(From) To) []To {
	converted := make([]To, len(items))
	for index, item := range items {
		converted[index] = convert(item)
	}
	return converted
}

func (api *API) readStatistics(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	days, err := strconv.Atoi(request.URL.Query().Get("days"))
	if err != nil {
		return application.ErrUnknownPeriod
	}
	report, err := api.useCases.Statistics.House(request.Context(), days)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		SinceMilliseconds int64                `json:"sinceAtMilliseconds"`
		UntilMilliseconds int64                `json:"untilAtMilliseconds"`
		Totals            houseTotalsBody      `json:"totals"`
		Before            houseTotalsBody      `json:"before"`
		Days              []dayBody            `json:"days"`
		Hours             []hourBody           `json:"hours"`
		Songs             []rankedSongBody     `json:"songs"`
		Shows             []showStatisticsBody `json:"shows"`
	}{
		report.Period.Since.UnixMilli(), report.Period.Until.UnixMilli(), toHouseTotalsBody(report.Now), toHouseTotalsBody(report.Before),
		convertAll(report.Days, func(day application.DayStatistics) dayBody {
			return dayBody{day.Day.UnixMilli(), toGatheringBody(day.Gathering)}
		}),
		convertAll(report.Hours, func(hour application.HourStatistics) hourBody {
			return hourBody{int(hour.Weekday), hour.Hour, hour.AverageAudience}
		}),
		convertAll(report.Songs, func(song application.SongStatistics) rankedSongBody {
			return rankedSongBody{song.SongKey, song.Title, song.Artist, song.Shows, song.LikedBy, toGatheringBody(song.Gathering)}
		}),
		convertAll(report.Shows, toShowStatisticsBody),
	})
}

type curvePointBody struct {
	AtMilliseconds int64   `json:"atMilliseconds"`
	Audience       float64 `json:"audience"`
	Applause       float64 `json:"applause"`
	Messages       int     `json:"messages"`
}

type playedSongBody struct {
	PerformanceID string `json:"performanceId"`
	Title         string `json:"title"`
	Artist        string `json:"artist"`
	// StartsAtMilliseconds is missing in a room that never closes.
	StartsAtMilliseconds int64 `json:"startsAtMilliseconds,omitempty"`
	Guests               int   `json:"guests"`
	gatheringBody
}

type highlightBody struct {
	Kind           application.HighlightKind `json:"kind"`
	AtMilliseconds int64                     `json:"atMilliseconds"`
	Value          float64                   `json:"value"`
	SongTitle      string                    `json:"songTitle,omitempty"`
}

type requestedSongBody struct {
	Title  string `json:"title"`
	Guests int    `json:"guests"`
}

type showChangeBody struct {
	Kind           application.ShowEventKind `json:"kind"`
	AtMilliseconds int64                     `json:"atMilliseconds"`
}

func (api *API) readShowStatistics(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	report, err := api.useCases.Statistics.Show(request.Context(), request.PathValue("showId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		SinceMilliseconds int64               `json:"sinceAtMilliseconds"`
		UntilMilliseconds int64               `json:"untilAtMilliseconds"`
		StepMilliseconds  int64               `json:"stepMilliseconds"`
		Show              showStatisticsBody  `json:"show"`
		Curve             []curvePointBody    `json:"curve"`
		Songs             []playedSongBody    `json:"songs"`
		Highlights        []highlightBody     `json:"highlights"`
		Requests          []requestedSongBody `json:"requests"`
		Changes           []showChangeBody    `json:"changes"`
	}{
		report.Period.Since.UnixMilli(), report.Period.Until.UnixMilli(), report.Step.Milliseconds(), toShowStatisticsBody(report.Totals),
		convertAll(report.Curve, func(point application.CurvePoint) curvePointBody {
			return curvePointBody{point.At.UnixMilli(), point.Audience, point.Applause, point.Messages}
		}),
		convertAll(report.Songs, toPlayedSongBody),
		convertAll(report.Highlights, func(highlight application.Highlight) highlightBody {
			return highlightBody{highlight.Kind, highlight.At.UnixMilli(), highlight.Value, highlight.Title}
		}),
		convertAll(report.Requests, func(song application.RequestedSong) requestedSongBody { return requestedSongBody(song) }),
		convertAll(report.Changes, func(change application.ShowChange) showChangeBody {
			return showChangeBody{change.Kind, change.At.UnixMilli()}
		}),
	})
}

func toPlayedSongBody(song application.PlayedSong) playedSongBody {
	body := playedSongBody{PerformanceID: song.PerformanceID, Title: song.Title, Artist: song.Artist, Guests: song.Guests, gatheringBody: toGatheringBody(song.Gathering)}
	if song.StartsAt != (time.Time{}) {
		body.StartsAtMilliseconds = song.StartsAt.UnixMilli()
	}
	return body
}

func (api *API) reviewMemory(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	memory, err := api.useCases.Memories.Review(request.Context(), request.PathValue("showId"))
	if err != nil {
		return err
	}
	return writeMemory(response, memory)
}
