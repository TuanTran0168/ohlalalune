package operations

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestReadinessFollowsTheChecks(t *testing.T) {
	var problem error
	handler := Handler(http.NotFoundHandler(), map[string]Check{"database": func(context.Context) error { return problem }})
	statusOf := func(path string) int {
		recorder := httptest.NewRecorder()
		handler.ServeHTTP(recorder, httptest.NewRequest(http.MethodGet, path, nil))
		return recorder.Code
	}
	if statusOf("/readyz") != http.StatusOK {
		t.Error("everything works, so the service is ready")
	}
	problem = errors.New("away")
	if statusOf("/readyz") != http.StatusServiceUnavailable || statusOf("/livez") != http.StatusOK {
		t.Error("a missing dependency means not ready, but still alive")
	}
}
