package kafka

import (
	"os"
	"strings"
	"testing"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

func TestDecodeWalletAnswer(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/wallet-event.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	answer, err := decodeWalletAnswer(body)
	if err != nil || answer.Kind != application.WalletCharge || answer.IsApplied || answer.Balance != 20 || answer.Revision != 3 {
		t.Fatalf("%+v, %v", answer, err)
	}
	for name, change := range map[string][2]string{
		"unknown kind":      {`"charge"`, `"steal"`},
		"unknown outcome":   {`"declined"`, `"perhaps"`},
		"guest is no guest": {`"guestId": "0194`, `"guestId": "x194`},
	} {
		if _, err := decodeWalletAnswer([]byte(strings.Replace(string(body), change[0], change[1], 1))); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
