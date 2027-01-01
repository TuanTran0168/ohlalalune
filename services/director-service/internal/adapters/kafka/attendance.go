package kafka

import (
	"context"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

const (
	attendancesPerSave = 500
	saveLimit          = 10 * time.Second
)

// AttendanceGroup is shared by all Directors, so each partition is read once.
const AttendanceGroup = "director-attendance"

func NewAttendanceConsumer(brokers []string, group string, store application.AttendanceStore, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicAttendanceRecorded)...)
	return broker.GroupConsumer{
		Client: client, Handler: attendanceHandler{store}, DeadLetterTopic: contracts.TopicAttendanceDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodeAttendance(record.Value); return err },
	}, err
}

type attendanceHandler struct{ store application.AttendanceStore }

func (handler attendanceHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	var batch []application.Attendance
	for _, record := range records {
		attendances, err := decodeAttendance(record.Value)
		if err != nil {
			return err
		}
		batch = append(batch, attendances...)
	}
	for start := 0; start < len(batch); start += attendancesPerSave {
		if err := handler.save(ctx, batch[start:min(start+attendancesPerSave, len(batch))]); err != nil {
			return err
		}
	}
	return nil
}

func (handler attendanceHandler) save(ctx context.Context, attendances []application.Attendance) error {
	ctx, cancel := context.WithTimeout(ctx, saveLimit)
	defer cancel()
	return handler.store.Record(ctx, attendances)
}

func decodeAttendance(body []byte) ([]application.Attendance, error) {
	message, err := contracts.DecodeMessage[contracts.AttendanceRecorded](body)
	if err != nil {
		return nil, err
	}
	recorded := message.Data
	for _, identifier := range append([]string{recorded.ShowID, recorded.PerformanceID}, recorded.GuestIDs...) {
		if _, err := uuid.Parse(identifier); err != nil {
			return nil, err
		}
	}
	heardAt := time.UnixMilli(message.OccurredAtMilliseconds)
	attendances := make([]application.Attendance, len(recorded.GuestIDs))
	for index, guestID := range recorded.GuestIDs {
		attendances[index] = application.Attendance{ShowID: recorded.ShowID, GuestID: guestID, SegmentID: recorded.SegmentID, PerformanceID: recorded.PerformanceID, HeardAt: heardAt}
	}
	return attendances, nil
}
