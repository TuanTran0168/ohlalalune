package httpapi

import (
	"net/http"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/draftdocument"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/programme"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/recording"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/staff"
)

type recordingBody struct {
	RecordingID           string `json:"recordingId"`
	Title                 string `json:"title"`
	Artist                string `json:"artist"`
	Status                string `json:"status"`
	SizeBytes             int64  `json:"sizeBytes"`
	CanRetry              bool   `json:"canRetry"`
	IsInUse               bool   `json:"isInUse"`
	CreatedAtMilliseconds int64  `json:"createdAtMilliseconds"`
	FailureReason         string `json:"failureReason,omitempty"`
	Kind                  string `json:"kind,omitempty"`
	DurationMilliseconds  int64  `json:"durationMilliseconds,omitempty"`
	PlayableURL           string `json:"playableUrl,omitempty"`
}

func recordingBodyOf(item recording.Recording, isInUse bool) recordingBody {
	body := recordingBody{
		RecordingID: item.ID, Title: item.Title, Artist: item.Artist, Status: string(item.Status), SizeBytes: item.OriginalBytes,
		CanRetry: item.CanRetry(), IsInUse: isInUse, CreatedAtMilliseconds: item.CreatedAt.UnixMilli(), FailureReason: string(item.Failure),
	}
	if item.Status == recording.Ready {
		body.SizeBytes, body.Kind = item.Published.Bytes, string(item.Published.Kind)
		body.DurationMilliseconds, body.PlayableURL = item.Published.Duration.Milliseconds(), programme.PublishedURL(item.Published.PlayableKey)
	}
	return body
}

func (api *API) listRecordings(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	archive, err := api.useCases.Recordings.List(request.Context())
	if err != nil {
		return err
	}
	bodies := make([]recordingBody, len(archive.Recordings))
	for index, item := range archive.Recordings {
		bodies[index] = recordingBodyOf(item.Recording, item.IsInUse)
	}
	return writeJSON(response, http.StatusOK, struct {
		Recordings   []recordingBody `json:"recordings"`
		UsedBytes    int64           `json:"usedBytes"`
		LimitBytes   int64           `json:"limitBytes"`
		MaximumBytes int64           `json:"maximumBytes"`
	}{bodies, archive.UsedBytes, archive.LimitBytes, recording.MaximumBytes})
}

func (api *API) beginRecording(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	body, err := readJSON[struct {
		Title      string `json:"title"`
		Artist     string `json:"artist"`
		RightsNote string `json:"rightsNote"`
		HasRights  bool   `json:"hasRights"`
		SizeBytes  int64  `json:"sizeBytes"`
	}](request)
	if err != nil {
		return err
	}
	announced, err := api.useCases.Recordings.Begin(request.Context(), member, application.RecordingDetails{
		Title: body.Title, Artist: body.Artist, RightsNote: body.RightsNote, HasRights: body.HasRights, Bytes: body.SizeBytes,
	})
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, recordingBodyOf(announced, false))
}

type uploadPartBody struct {
	PartNumber  int    `json:"partNumber"`
	OffsetBytes int64  `json:"offsetBytes"`
	SizeBytes   int64  `json:"sizeBytes"`
	URL         string `json:"url"`
}

func (api *API) signUploadParts(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	signed, err := api.useCases.Recordings.SignParts(request.Context(), request.PathValue("recordingId"))
	if err != nil {
		return err
	}
	parts := make([]uploadPartBody, len(signed))
	for index, part := range signed {
		parts[index] = uploadPartBody{part.Number, part.Offset, part.Bytes, part.URL}
	}
	return writeJSON(response, http.StatusOK, struct {
		Parts []uploadPartBody `json:"parts"`
	}{parts})
}

func (api *API) completeUpload(response http.ResponseWriter, request *http.Request, _ staff.Member) error {
	completed, err := api.useCases.Recordings.Complete(request.Context(), request.PathValue("recordingId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, recordingBodyOf(completed, false))
}

func (api *API) retryRecording(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	retried, err := api.useCases.Recordings.Retry(request.Context(), member, request.PathValue("recordingId"))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusOK, recordingBodyOf(retried, false))
}

func (api *API) removeRecording(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	if err := api.useCases.Recordings.Remove(request.Context(), member, request.PathValue("recordingId")); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}

func (api *API) composeProgramme(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	document, err := readJSON[draftdocument.Document](request)
	if err != nil {
		return err
	}
	key, err := api.useCases.Composer.Compose(request.Context(), member, draftdocument.ToDraft(document))
	if err != nil {
		return err
	}
	return writeJSON(response, http.StatusCreated, struct {
		ProgrammeKey string `json:"programmeKey"`
	}{key})
}

func (api *API) removeProgramme(response http.ResponseWriter, request *http.Request, member staff.Member) error {
	if err := api.useCases.Composer.Remove(request.Context(), member, request.PathValue("programmeKey")); err != nil {
		return err
	}
	writeNothing(response)
	return nil
}
