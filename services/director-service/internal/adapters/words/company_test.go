package words

import (
	"slices"
	"strings"
	"testing"
	"unicode/utf8"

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

// longestLine still fits into three rows of the chat on a phone.
const longestLine = 80

func TestEveryVoiceHasLinesOfItsOwnAboutEveryTopic(t *testing.T) {
	cast, seen := Company{}.Cast(), map[string]bool{}
	check := func(text string) {
		t.Helper()
		if text == "" || strings.Contains(text, title) || strings.Contains(text, "““") || seen[text] || utf8.RuneCountInString(text) > longestLine {
			t.Errorf("empty, unfinished, too long or said before: %q", text)
		}
		seen[text] = true
	}
	for _, voice := range company.Voices {
		speaker := slices.Index(cast.Voices, voice)
		if speaker < 0 || speaker >= len(company.Voices) {
			t.Fatalf("the first guests do not have the %s voice", voice)
		}
		for _, topic := range company.Topics {
			if count := cast.Lines[voice][topic]; count < 3 {
				t.Errorf("the %s voice has only %d lines about %s", voice, count, topic)
			}
			for line := range cast.Lines[voice][topic] {
				check(Company{}.Line(speaker, topic, line, "Mưa đêm"))
			}
		}
	}
	for number := range company.MaximumSeats {
		check(Company{}.Line(number, company.TopicSignature, 0, ""))
	}
}

func TestATitleNobodyKnowsIsNotTold(t *testing.T) {
	cast := Company{}.Cast()
	for speaker := range company.Voices {
		for line := range cast.Lines[cast.Voices[speaker]][company.TopicSongName] {
			if text := (Company{}).Line(speaker, company.TopicSongName, line, ""); text != "" {
				t.Errorf("a title nobody knows: %q", text)
			}
		}
	}
}

func TestNobodyPassesForAPersonWhenAsked(t *testing.T) {
	for voice, topics := range companionLines {
		for _, line := range topics[company.TopicIdentity] {
			if !strings.Contains(strings.ToLower(line), "giả lập") {
				t.Errorf("the %s voice hides what it is: %q", voice, line)
			}
		}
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
		"tiếng sáo hay thật":       company.MeaningPraise,
		"hay quá đi":               company.MeaningPraise,
		"nghe hay nhìn":            company.MeaningUnclear,
		"nay nhớ nhà ghê":          company.MeaningSadness,
		"chào, mệt quá":            company.MeaningSadness,
		"mệt quá, đi ngủ đây":      company.MeaningGoodbye,
		"Chào, bạn là bot hả?":     company.MeaningIdentity,
		"có ai là người thật ko":   company.MeaningIdentity,
	} {
		if got := (Company{}).Understand(text); got != meaning {
			t.Errorf("%q means %s, not %s", text, meaning, got)
		}
	}
}
