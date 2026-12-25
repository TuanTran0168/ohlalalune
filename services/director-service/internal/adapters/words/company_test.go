package words

import (
	"strings"
	"testing"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

func TestEverySimulatedGuestHasANameOfItsOwn(t *testing.T) {
	seen := map[string]bool{}
	for number := range company.MaximumSeats {
		name := Company{}.Name(number)
		if clean, err := guest.CleanDisplayName(name); err != nil || clean != name || seen[name] {
			t.Errorf("guest %d is called %q: %v", number, name, err)
		}
		seen[name] = true
	}
}

func TestThereAreLinesAboutEveryTopic(t *testing.T) {
	counts := Company{}.LineCounts()
	for _, topic := range company.Topics {
		if counts[topic] < 3 {
			t.Errorf("only %d lines about %s", counts[topic], topic)
		}
		for line := range counts[topic] {
			text := Company{}.Line(topic, line, "Mưa đêm")
			if text == "" || strings.Contains(text, title) {
				t.Errorf("%s %d says %q", topic, line, text)
			}
		}
	}
	if text := (Company{}).Line(company.TopicSongName, 0, ""); text != "" {
		t.Errorf("a title nobody knows: %q", text)
	}
}

func TestWhatPeopleSayIsUnderstood(t *testing.T) {
	for text, meaning := range map[string]company.Meaning{
		"Chào cả nhà!":             company.MeaningGreeting,
		"hi mn":                    company.MeaningGreeting,
		"để mình nghĩ chi tiết":    company.MeaningUnclear,
		"Bài gì vậy mọi người?":    company.MeaningSongName,
		"hello, bai gi day":        company.MeaningSongName,
		"cảm ơn nha":               company.MeaningThanks,
		"Cảm ơn, mình đi ngủ đây.": company.MeaningGoodbye,
		"=))))":                    company.MeaningLaughter,
		"tiếng sáo hay thật":       company.MeaningUnclear,
	} {
		if got := (Company{}).Understand(text); got != meaning {
			t.Errorf("%q means %s, not %s", text, meaning, got)
		}
	}
}
