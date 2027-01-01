package httpapi

import (
	"net/http"
	"slices"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
)

type backstageShow struct {
	ShowID      string `json:"showId"`
	Title       string `json:"title"`
	Revision    int64  `json:"revision"`
	ConductedBy string `json:"conductedBy"`
}

func (api *API) readBackstage(response http.ResponseWriter, request *http.Request) error {
	totals, err := api.useCases.Backstage.Read(request.Context())
	if err != nil {
		return err
	}
	shows := slices.Grow([]backstageShow{}, len(totals.Shows))
	for _, item := range totals.Shows {
		shows = append(shows, backstageShow(item))
	}
	servers := slices.Grow([]contracts.InstanceStatus{}, len(totals.RealtimeServers))
	for _, server := range totals.RealtimeServers {
		servers = append(servers, contracts.InstanceStatus{
			InstanceID: server.InstanceID, Connections: server.Connections, MessagesPerSecond: server.MessagesPerSec,
			DriftP95Milliseconds: server.DriftP95.Milliseconds(), LoadLevel: server.LoadSheddingStep, ReportedAtMilliseconds: server.ReportedAt.UnixMilli(),
		})
	}
	return writeJSON(response, http.StatusOK, struct {
		MeasuredAtMilliseconds      int64                      `json:"measuredAtMilliseconds"`
		DirectorInstance            string                     `json:"directorInstance"`
		IsRealtimeKnown             bool                       `json:"isRealtimeKnown"`
		OutboxBacklog               int64                      `json:"outboxBacklog"`
		OldestUnsentMilliseconds    int64                      `json:"oldestUnsentMilliseconds"`
		DatabaseLatencyMilliseconds float64                    `json:"databaseLatencyMilliseconds"`
		Shows                       []backstageShow            `json:"shows"`
		RealtimeServers             []contracts.InstanceStatus `json:"realtimeServers"`
	}{
		totals.MeasuredAt.UnixMilli(), totals.DirectorInstance, totals.IsRealtimeKnown, totals.OutboxBacklog,
		totals.OldestUnsentAge.Milliseconds(), float64(totals.DatabaseLatency.Microseconds()) / 1000, shows, servers,
	})
}
