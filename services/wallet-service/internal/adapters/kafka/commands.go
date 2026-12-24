// Package kafka brings commands to the wallet.
package kafka

import (
	"context"
	"fmt"
	"log/slog"
	"time"

	"github.com/google/uuid"
	"github.com/prometheus/client_golang/prometheus"
	"github.com/twmb/franz-go/pkg/kgo"

	contracts "github.com/TuanTran0168/ohlalalune/contracts/go"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/wallet"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
)

const (
	clientID     = "wallet-service"
	commandLimit = 5 * time.Second
	day          = 24 * time.Hour
	// CommandGroup is shared by all wallets, so each command is read once.
	CommandGroup = "wallet-commands"
)

var topics = map[string]broker.TopicSettings{
	contracts.TopicWalletCommand:     broker.KeptFor(7 * day),
	contracts.TopicWalletEvent:       broker.KeptFor(7 * day),
	contracts.TopicWalletDeadLetter:  broker.KeptFor(30 * day),
	contracts.TopicPaymentCommand:    broker.KeptFor(7 * day),
	contracts.TopicPaymentEvent:      broker.KeptFor(7 * day),
	contracts.TopicPaymentDeadLetter: broker.KeptFor(30 * day),
}

func NewClient(brokers []string, options ...kgo.Opt) (*kgo.Client, error) {
	return broker.NewClient(brokers, clientID, options...)
}

func EnsureTopics(ctx context.Context, client *kgo.Client, replicationFactor int) error {
	return broker.EnsureTopics(ctx, client, replicationFactor, topics)
}

func NewCommandConsumer(brokers []string, group string, execute application.ExecuteCommand, counter *prometheus.CounterVec, logger *slog.Logger) (broker.GroupConsumer, error) {
	client, err := NewClient(brokers, broker.ConsumerOptions(group, contracts.TopicWalletCommand)...)
	return broker.GroupConsumer{
		Client: client, Handler: commandHandler{execute, counter}, DeadLetterTopic: contracts.TopicWalletDeadLetter, Logger: logger,
		Check: func(record *kgo.Record) error { _, err := decodeCommand(record.Value); return err },
	}, err
}

func NewCommandCounter(registry prometheus.Registerer) *prometheus.CounterVec {
	counter := prometheus.NewCounterVec(prometheus.CounterOpts{Name: "wallet_commands_total", Help: "Commands by kind and outcome."}, []string{"kind", "outcome"})
	registry.MustRegister(counter)
	return counter
}

type commandHandler struct {
	execute application.ExecuteCommand
	counter *prometheus.CounterVec
}

// Handle works one after another: two commands of one guest must keep their order.
func (handler commandHandler) Handle(ctx context.Context, records []*kgo.Record) error {
	for _, record := range records {
		command, err := decodeCommand(record.Value)
		if err != nil {
			return err
		}
		if err := handler.carryOut(ctx, command); err != nil {
			return err
		}
	}
	return nil
}

func (handler commandHandler) carryOut(ctx context.Context, command wallet.Command) error {
	ctx, cancel := context.WithTimeout(ctx, commandLimit)
	defer cancel()
	outcome, isRepeated, err := handler.execute.Execute(ctx, command)
	if err != nil {
		return err
	}
	result := "applied"
	switch {
	case isRepeated:
		result = "repeated"
	case !outcome.IsApplied():
		result = string(outcome.Declined)
	}
	handler.counter.WithLabelValues(string(command.Kind), result).Inc()
	return nil
}

func decodeCommand(body []byte) (wallet.Command, error) {
	message, err := contracts.DecodeMessage[contracts.WalletCommand](body)
	if err != nil {
		return wallet.Command{}, err
	}
	data := message.Data
	command := wallet.Command{ID: data.CommandID, GuestID: data.GuestID, Kind: wallet.Kind(data.Kind), Points: data.Points, ReferenceID: data.ReferenceID}
	if data.ExpiresAtMilliseconds > 0 {
		command.ExpiresAt = time.UnixMilli(data.ExpiresAtMilliseconds)
	}
	switch command.Kind {
	case wallet.Charge, wallet.Refund, wallet.Gift:
	default:
		return command, fmt.Errorf("unknown kind %q", data.Kind)
	}
	if command.ID == "" || command.ReferenceID == "" {
		return command, fmt.Errorf("a command needs an identifier and a reference")
	}
	if command.Points < 1 || command.Points > contracts.MaximumWalletPoints {
		return command, fmt.Errorf("%d points cannot be moved", command.Points)
	}
	_, err = uuid.Parse(command.GuestID)
	return command, err
}
