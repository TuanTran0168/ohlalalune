package kafka

import (
	"os"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/payment"
)

func TestDecodePaymentCommand(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/payment-command.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	command, err := decodePaymentCommand(body)
	if err != nil || command.Kind != application.PaymentOpen || command.Request.Price != (payment.Money{Amount: 120_000, Currency: "vnd"}) ||
		!command.Request.ExpiresAt.Equal(time.UnixMilli(1_800_000_600_000)) {
		t.Fatalf("%+v, %v", command, err)
	}
	for name, change := range map[string][2]string{
		"unknown kind": {`"open"`, `"steal"`},
		"no money":     {`120000`, `0`},
		"no name":      {`"Đêm nhung đỏ"`, `""`},
	} {
		if _, err := decodePaymentCommand([]byte(strings.Replace(string(body), change[0], change[1], 1))); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
	refund := `{"messageId":"m","schemaVersion":1,"data":{"paymentId":"order","kind":"refund"}}`
	if command, err := decodePaymentCommand([]byte(refund)); err != nil || command.Request.ID != "order" {
		t.Errorf("%+v, %v", command, err)
	}
}
