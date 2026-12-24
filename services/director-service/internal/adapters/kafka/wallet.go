package kafka

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

const (
	// WalletGroup is shared by all Directors, so each answer is read once.
	WalletGroup = "director-wallet-events"
	settleLimit = 5 * time.Second
)

// Settler is the part of the box office that listens to the wallet.
type Settler interface {
	Settle(ctx context.Context, answer application.WalletAnswer) error
}

func NewWalletConsumer(brokers []string, group string, settler Settler, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicWalletEvent)...)
	return broker.GroupConsumer{
		Client: client, Handler: walletHandler{settler, logger}, DeadLetterTopic: contracts.TopicWalletDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodeWalletAnswer(record.Value); return err },
	}, err
}

type walletHandler struct {
	settler Settler
	logger  *slog.Logger
}

func (handler walletHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	for _, record := range records {
		answer, err := decodeWalletAnswer(record.Value)
		if err != nil {
			return err
		}
		if answer.Kind == application.WalletRefund && !answer.IsApplied {
			handler.logger.Error("the wallet refused a refund", "commandId", answer.ID)
		}
		if err := handler.settle(ctx, answer); err != nil {
			return err
		}
	}
	return nil
}

func (handler walletHandler) settle(ctx context.Context, answer application.WalletAnswer) error {
	ctx, cancel := context.WithTimeout(ctx, settleLimit)
	defer cancel()
	return handler.settler.Settle(ctx, answer)
}

func decodeWalletAnswer(body []byte) (application.WalletAnswer, error) {
	message, err := contracts.DecodeMessage[contracts.WalletEvent](body)
	if err != nil {
		return application.WalletAnswer{}, err
	}
	data := message.Data
	answer := application.WalletAnswer{
		WalletCommand: application.WalletCommand{
			ID: data.CommandID, GuestID: data.GuestID, Kind: application.WalletCommandKind(data.Kind), Points: data.Points, ReferenceID: data.ReferenceID,
		},
		IsApplied: data.Outcome == contracts.WalletApplied, Balance: data.Balance, Revision: data.WalletRevision,
	}
	switch answer.Kind {
	case application.WalletCharge, application.WalletRefund, application.WalletGift:
	default:
		return answer, fmt.Errorf("unknown kind %q", data.Kind)
	}
	if data.Outcome != contracts.WalletApplied && data.Outcome != contracts.WalletDeclined {
		return answer, fmt.Errorf("unknown outcome %q", data.Outcome)
	}
	_, err = uuid.Parse(answer.GuestID)
	return answer, err
}
