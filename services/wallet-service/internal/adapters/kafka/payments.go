package kafka

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

// PaymentGroup is shared by all wallets, so each command is read once.
const PaymentGroup = "wallet-payment-commands"

type PaymentTaker interface {
	Execute(ctx context.Context, command application.PaymentCommand) error
}

func NewPaymentConsumer(brokers []string, group string, taker PaymentTaker, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicPaymentCommand)...)
	return broker.GroupConsumer{
		Client: client, Handler: paymentHandler{taker}, DeadLetterTopic: contracts.TopicPaymentDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodePaymentCommand(record.Value); return err },
	}, err
}

type paymentHandler struct{ taker PaymentTaker }

func (handler paymentHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	for _, record := range records {
		command, err := decodePaymentCommand(record.Value)
		if err != nil {
			return err
		}
		if err := handler.take(ctx, command); err != nil {
			return err
		}
	}
	return nil
}

func (handler paymentHandler) take(ctx context.Context, command application.PaymentCommand) error {
	ctx, cancel := context.WithTimeout(ctx, commandLimit)
	defer cancel()
	return handler.taker.Execute(ctx, command)
}

func decodePaymentCommand(body []byte) (application.PaymentCommand, error) {
	message, err := contracts.DecodeMessage[contracts.PaymentCommand](body)
	if err != nil {
		return application.PaymentCommand{}, err
	}
	data := message.Data
	command := application.PaymentCommand{Kind: application.PaymentCommandKind(data.Kind), Request: payment.Request{ID: data.PaymentID}}
	if data.PaymentID == "" {
		return command, fmt.Errorf("a payment needs an identifier")
	}
	switch command.Kind {
	case application.PaymentCancel, application.PaymentRefund:
		return command, nil
	case application.PaymentOpen:
	default:
		return command, fmt.Errorf("unknown kind %q", data.Kind)
	}
	if data.Amount < 1 || data.Currency == "" || data.Description == "" || data.ReturnPath == "" || data.ExpiresAtMilliseconds < 1 {
		return command, fmt.Errorf("the payment is incomplete")
	}
	command.Request.Price = payment.Money{Amount: data.Amount, Currency: data.Currency}
	command.Request.Description, command.Request.ReturnPath = data.Description, data.ReturnPath
	command.Request.ExpiresAt = time.UnixMilli(data.ExpiresAtMilliseconds)
	return command, nil
}
