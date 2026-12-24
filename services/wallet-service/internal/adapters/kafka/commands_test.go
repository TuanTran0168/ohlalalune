package kafka

import (
	"os"
	"strings"
	"testing"

	"github.com/TuanTran0168/ohlalalune/services/wallet-service/internal/domain/wallet"
)

func TestDecodeCommand(t *testing.T) {
	body, err := os.ReadFile("../../../../../contracts/fixtures/kafka/wallet-command.v1.json")
	if err != nil {
		t.Fatal(err)
	}
	command, err := decodeCommand(body)
	if err != nil || command.Kind != wallet.Charge || command.Points != 50 {
		t.Fatalf("%+v, %v", command, err)
	}
	for name, change := range map[string][2]string{
		"unknown kind":      {`"charge"`, `"steal"`},
		"negative points":   {`"points": 50`, `"points": -50`},
		"too many points":   {`"points": 50`, `"points": 5000000`},
		"guest is no guest": {`"guestId": "0194`, `"guestId": "x194`},
		"other version":     {`"schemaVersion": 1`, `"schemaVersion": 2`},
	} {
		changed := strings.Replace(string(body), change[0], change[1], 1)
		if changed == string(body) {
			t.Fatalf("%s: the fixture has nothing to change", name)
		}
		if _, err := decodeCommand([]byte(changed)); err == nil {
			t.Errorf("%s was accepted", name)
		}
	}
}
