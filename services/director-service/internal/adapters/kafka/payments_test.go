package kafka

import (
	"os"
	"strings"
	"testing"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

func TestDecodePaymentAnswer(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/payment-event.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	answer, err := decodePaymentAnswer(body)
	if err != nil || answer.Status != application.PaymentIsOpen || !strings.HasPrefix(answer.PayURL, "https://") {
		t.Fatalf("%+v, %v", answer, err)
	}
	for name, change := range map[string][2]string{
		"unknown status": {`"open"`, `"perhaps"`},
		"no address":     {`"payUrl"`, `"other"`},
		"no order":       {`"paymentId": "0194`, `"paymentId": "x194`},
	} {
		if _, err := decodePaymentAnswer([]byte(strings.Replace(string(body), change[0], change[1], 1))); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
