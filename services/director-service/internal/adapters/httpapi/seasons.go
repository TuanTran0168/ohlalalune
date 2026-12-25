package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/season"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type seasonBody struct {
	SeasonKey            season.Key `json:"seasonKey"`
	StartsAtMilliseconds int64      `json:"startsAtMilliseconds"`
	EndsAtMilliseconds   int64      `json:"endsAtMilliseconds"`
}

func toSeasonBody(shown season.Season) seasonBody {
	return seasonBody{shown.Key, shown.StartsAt.UnixMilli(), shown.EndsAt.UnixMilli()}
}

func (api *API) listSeasons(response http.ResponseWriter, request *http.Request) error {
	seasons, err := api.useCases.Seasons.List(request.Context())
	if err != nil {
		return err
	}
	bodies := make([]seasonBody, len(seasons))
	for index, shown := range seasons {
		bodies[index] = toSeasonBody(shown)
	}
	return writeJSON(response, http.StatusOK, struct {
		ServerTimeMilliseconds int64        `json:"serverTimeMilliseconds"`
		Seasons                []seasonBody `json:"seasons"`
	}{api.useCases.Clock.Now().UnixMilli(), bodies})
}

func (api *API) listSeasonSwitches(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	states, err := api.useCases.House.SeasonSwitches(request.Context())
	if err != nil {
		return err
	}
	type switchState struct {
		seasonBody
		IsOn bool `json:"isOn"`
	}
	switches := make([]switchState, len(states))
	for index, state := range states {
		switches[index] = switchState{toSeasonBody(state.Season), state.IsOn}
	}
	return writeJSON(response, http.StatusOK, struct {
		Switches []switchState `json:"switches"`
	}{switches})
}

func (api *API) putSeasonSwitch(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		SeasonKey season.Key `json:"seasonKey"`
		IsOn      bool       `json:"isOn"`
	}](request)
	if err != nil {
		return err
	}
	return answerNothing(response, api.useCases.House.SwitchSeason(request.Context(), member, body.SeasonKey, body.IsOn))
}
