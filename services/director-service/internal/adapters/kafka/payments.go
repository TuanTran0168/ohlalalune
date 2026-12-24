package kafka

import (
	"context"
	"fmt"
	"log/slog"

	"github.com/google/uuid"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

// PaymentGroup is shared by all Directors, so each answer is read once.
const PaymentGroup = "director-payment-events"

// PaymentSettler is the part of the box office that hears about cards.
type PaymentSettler interface {
	SettlePayment(ctx context.Context, answer application.PaymentAnswer) error
}

func NewPaymentConsumer(brokers []string, group string, settler PaymentSettler, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicPaymentEvent)...)
	return broker.GroupConsumer{
		Client: client, Handler: paymentHandler{settler, logger}, DeadLetterTopic: contracts.TopicPaymentDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodePaymentAnswer(record.Value); return err },
	}, err
}

type paymentHandler struct {
	settler PaymentSettler
	logger  *slog.Logger
}

func (handler paymentHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	for _, record := range records {
		answer, err := decodePaymentAnswer(record.Value)
		if err != nil {
			return err
		}
		if answer.Status == application.PaymentRefundFailed {
			handler.logger.Error("a refund failed and waits for the staff", "orderId", answer.PaymentID)
		}
		if err := handler.settle(ctx, answer); err != nil {
			return err
		}
	}
	return nil
}

func (handler paymentHandler) settle(ctx context.Context, answer application.PaymentAnswer) error {
	ctx, cancel := context.WithTimeout(ctx, settleLimit)
	defer cancel()
	return handler.settler.SettlePayment(ctx, answer)
}

func decodePaymentAnswer(body []byte) (application.PaymentAnswer, error) {
	message, err := contracts.DecodeMessage[contracts.PaymentEvent](body)
	if err != nil {
		return application.PaymentAnswer{}, err
	}
	data := message.Data
	answer := application.PaymentAnswer{
		PaymentID: data.PaymentID, Status: application.PaymentStatus(data.Status), PayURL: data.PayURL, IsTooLate: data.CloseReason == contracts.PaymentTooLate,
	}
	switch answer.Status {
	case application.PaymentIsOpen:
		if answer.PayURL == "" {
			return answer, fmt.Errorf("an open payment needs an address")
		}
	case application.PaymentIsPaid, application.PaymentIsClosed, application.PaymentIsRefunded, application.PaymentRefundFailed:
	default:
		return answer, fmt.Errorf("unknown status %q", data.Status)
	}
	_, err = uuid.Parse(answer.PaymentID)
	return answer, err
}
