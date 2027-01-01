package httpapi

import (
	"encoding/json"
	"net/http"
)

func writeJSON(response http.ResponseWriter, status int, body any) error {
	encoded, err := json.Marshal(body)
	if err != nil {
		return err
	}
	response.Header().Set("Content-Type", "application/json")
	response.WriteHeader(status)
	_, _ = response.Write(encoded) // a failed write means the guest left
	return nil
}

// answerNothing is for changes that leave nothing to tell but whether they worked.
func answerNothing(response http.ResponseWriter, err error) error {
	if err == nil {
		response.WriteHeader(http.StatusNoContent)
	}
	return err
}

func readJSON[Body any](request *http.Request) (Body, error) {
	var body Body
	decoder := json.NewDecoder(request.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&body); err != nil {
		return body, errInvalidBody
	}
	if decoder.More() {
		return body, errInvalidBody
	}
	return body, nil
}
