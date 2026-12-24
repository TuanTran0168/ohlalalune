package postgres

import (
	"context"
	"time"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/contractmapping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/moderation"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/seating"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

// outboxWriter writes announcements next to the change they announce, in the same
// transaction. The outbox relays send them to Kafka afterwards.
type outboxWriter struct {
	connection  database.Queryer
	identifiers application.IdentifierGenerator
	clock       application.Clock
}

func (box outboxWriter) ShowChanged(ctx context.Context, timeline show.Timeline) error {
	return announce(ctx, box, contracts.TopicShowTimeline, timeline.ShowID, contractmapping.Timeline(timeline))
}

func (box outboxWriter) ShowRetired(ctx context.Context, showID string) error {
	return outbox.Write(ctx, box.connection, contracts.TopicShowTimeline, showID, nil)
}

func (box outboxWriter) TableChanged(ctx context.Context, table seating.Table) error {
	return announce(ctx, box, contracts.TopicTableState, tableKey(table.ShowID, table.ID), contractmapping.Table(table))
}

func (box outboxWriter) TableRetired(ctx context.Context, showID, tableID string) error {
	return outbox.Write(ctx, box.connection, contracts.TopicTableState, tableKey(showID, tableID), nil)
}

func (box outboxWriter) ModerationChanged(ctx context.Context, state moderation.State) error {
	return announce(ctx, box, contracts.TopicModerationState, state.GuestID, contractmapping.Moderation(state))
}

func (box outboxWriter) Command(ctx context.Context, command application.WalletCommand) error {
	message := contracts.WalletCommand{WalletMovement: contracts.WalletMovement{
		CommandID: command.ID, GuestID: command.GuestID, Kind: string(command.Kind), Points: command.Points, ReferenceID: command.ReferenceID,
	}}
	if !command.ExpiresAt.IsZero() {
		message.ExpiresAtMilliseconds = command.ExpiresAt.UnixMilli()
	}
	return announce(ctx, box, contracts.TopicWalletCommand, command.GuestID, message)
}

// currency is written with every amount, although there is only one today: a
// number without its currency is how money gets lost.
const currency = "vnd"

func (box outboxWriter) CommandPayment(ctx context.Context, command application.PaymentCommand) error {
	message := contracts.PaymentCommand{PaymentID: command.PaymentID, Kind: string(command.Kind)}
	if command.Kind == application.PaymentOpen {
		message.Amount, message.Currency, message.Description = command.VND, currency, command.Description
		message.ReturnPath, message.ExpiresAtMilliseconds = command.ReturnPath, command.ExpiresAt.UnixMilli()
	}
	return announce(ctx, box, contracts.TopicPaymentCommand, command.PaymentID, message)
}

func (box outboxWriter) Prepare(ctx context.Context, recordingID string, expiresAt time.Time) error {
	return announce(ctx, box, contracts.TopicMediaCommand, recordingID, contracts.MediaCommand{
		// An uploaded file is named after its recording.
		RecordingID: recordingID, OriginalKey: recordingID, ExpiresAtMilliseconds: expiresAt.UnixMilli(),
	})
}

func tableKey(showID, tableID string) string { return showID + ":" + tableID }

func announce[Data any](ctx context.Context, box outboxWriter, topic, key string, data Data) error {
	return outbox.Write(ctx, box.connection, topic, key, contracts.Message[Data]{
		MessageID: box.identifiers.NewID(), SchemaVersion: contracts.SchemaVersion,
		OccurredAtMilliseconds: box.clock.Now().UnixMilli(), Data: data,
	})
}
