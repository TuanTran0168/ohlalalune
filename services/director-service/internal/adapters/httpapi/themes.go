package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/theme"
)

type themeChangeBody struct {
	ShowID               string    `json:"showId,omitempty"`
	ThemeKey             theme.Key `json:"themeKey,omitempty"`
	StartsAtMilliseconds int64     `json:"startsAtMilliseconds"`
}

func toThemeChangeBodies(changes theme.Changes) []themeChangeBody {
	bodies := make([]themeChangeBody, len(changes))
	for index, change := range changes {
		bodies[index] = themeChangeBody{change.ShowID, change.Key, change.StartsAt.UnixMilli()}
	}
	return bodies
}

func (api *API) listThemes(response http.ResponseWriter, request *http.Request) error {
	changes, err := api.useCases.Themes.List(request.Context())
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		ServerTimeMilliseconds int64             `json:"serverTimeMilliseconds"`
		Changes                []themeChangeBody `json:"changes"`
	}{api.useCases.Clock.Now().UnixMilli(), toThemeChangeBodies(changes)})
}

func (api *API) readWardrobe(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	wardrobe, err := api.useCases.House.Wardrobe(request.Context())
	if err != nil {
		return err
	}
	type themeSwitch struct {
		ThemeKey theme.Key `json:"themeKey"`
		IsOn     bool      `json:"isOn"`
	}
	switches := make([]themeSwitch, len(theme.EveryKey))
	for index, key := range theme.EveryKey {
		switches[index] = themeSwitch{key, wardrobe.Switches.IsOn(key)}
	}
	return writeJSON(response, http.StatusOK, struct {
		ServerTimeMilliseconds int64             `json:"serverTimeMilliseconds"`
		Switches               []themeSwitch     `json:"switches"`
		Changes                []themeChangeBody `json:"changes"`
	}{api.useCases.Clock.Now().UnixMilli(), switches, toThemeChangeBodies(wardrobe.Changes)})
}

func (api *API) chooseTheme(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		ShowID   string    `json:"showId"`
		ThemeKey theme.Key `json:"themeKey"`
	}](request)
	if err != nil {
		return err
	}
	startsAt, err := api.useCases.House.ChooseTheme(request.Context(), member, body.ShowID, body.ThemeKey)
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, struct {
		StartsAtMilliseconds int64 `json:"startsAtMilliseconds"`
	}{startsAt.UnixMilli()})
}

func (api *API) switchTheme(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		IsOn bool `json:"isOn"`
	}](request)
	if err != nil {
		return err
	}
	key := theme.Key(request.PathValue("themeKey"))
	return answerNothing(response, api.useCases.House.SwitchTheme(request.Context(), member, key, body.IsOn))
}
