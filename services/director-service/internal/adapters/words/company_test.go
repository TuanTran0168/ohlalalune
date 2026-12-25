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
				check(Company{}.Line(company.Act{Guest: speaker, Topic: topic, Line: line}, "Mưa đêm"))
			}
		}
	}
	for number := range company.MaximumSeats {
		check(Company{}.Line(company.Act{Guest: number, Topic: company.TopicSignature}, ""))
	}
}

func TestATitleNobodyKnowsIsNotTold(t *testing.T) {
	cast := Company{}.Cast()
	for speaker := range company.Voices {
		for line := range cast.Lines[cast.Voices[speaker]][company.TopicSongName] {
			if text := (Company{}).Line(company.Act{Guest: speaker, Topic: company.TopicSongName, Line: line}, ""); text != "" {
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

func TestAnyTwoVoicesHaveSomethingToTalkAbout(t *testing.T) {
	cast := Company{}.Cast()
	canTalk, smallestRoom := map[[2]company.Voice]bool{}, 0
	for number, exchange := range cast.Exchanges {
		if len(exchange) < 2 || len(exchange) > 4 {
			t.Errorf("exchange %d has %d turns", number, len(exchange))
			continue
		}
		one, other := exchange[0], exchange[1]
		canTalk[[2]company.Voice{one, other}], canTalk[[2]company.Voice{other, one}] = true, true
		speakers := map[company.Voice]int{one: slices.Index(cast.Voices, one), other: slices.Index(cast.Voices, other)}
		if max(speakers[one], speakers[other]) < 3 {
			smallestRoom++
		}
		text := ""
		for turn, voice := range exchange {
			if voice != exchange[turn%2] {
				t.Errorf("exchange %d: it is not the turn of the %s voice", number, voice)
			}
			line := Company{}.Line(company.Act{
				Guest: speakers[voice], Partner: speakers[exchange[(turn+1)%2]], Topic: company.TopicExchange, Line: number, Turn: turn,
			}, "")
			if line == "" || strings.Contains(line, partner) || utf8.RuneCountInString(line) > longestLine {
				t.Errorf("exchange %d: %q", number, line)
			}
			text += line
		}
		if !strings.Contains(text, Company{}.Name(speakers[one])) && !strings.Contains(text, Company{}.Name(speakers[other])) {
			t.Errorf("exchange %d calls nobody by name", number)
		}
	}
	for index, one := range company.Voices {
		for _, other := range company.Voices[index+1:] {
			if !canTalk[[2]company.Voice{one, other}] {
				t.Errorf("%s and %s have nothing to say to each other", one, other)
			}
		}
	}
	if smallestRoom < 3 {
		t.Errorf("three guests have only %d exchanges", smallestRoom)
	}
}
