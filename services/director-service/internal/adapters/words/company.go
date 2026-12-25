package words

import (
	"fmt"
	"slices"
	"strings"
	"unicode"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/company"
)

// Company is what simulated guests say. They talk about the music and the room,
// and never claim a life outside of it.
type Company struct{}

func (Company) Name(guest int) string { return companionWith(guest).name }

func (Company) Cast() company.Cast {
	cast := company.Cast{Lines: make(map[company.Voice]map[company.Topic]int, len(companionLines))}
	for _, companion := range companions {
		cast.Voices = append(cast.Voices, companion.voice)
	}
	for voice, topics := range companionLines {
		cast.Lines[voice] = make(map[company.Topic]int, len(topics))
		for topic, lines := range topics {
			cast.Lines[voice][topic] = len(lines)
		}
	}
	return cast
}

func (Company) Line(guest int, topic company.Topic, line int, songTitle string) string {
	companion := companionWith(guest)
	if topic == company.TopicSignature {
		return companion.signature
	}
	pattern := companionLines[companion.voice][topic][line]
	if !strings.Contains(pattern, title) {
		return pattern
	}
	if songTitle == "" {
		return ""
	}
	return strings.ReplaceAll(pattern, title, fmt.Sprintf("“%s”", songTitle))
}

func companionWith(guest int) companion { return companions[guest%len(companions)] }

type understanding struct {
	meaning company.Meaning
	phrases []string
}

// A message may mean several things. The first one that is found counts: a
// question before a greeting, and whoever says thanks and goodbye is leaving.
var understandings = []understanding{
	{company.MeaningIdentity, []string{
		"người thật", "nguoi that", "người thiệt", "nguoi thiet", "bot", "robot", "giả lập", "gia lap",
		"bạn là ai", "ban la ai", "là máy", "la may",
	}},
	{company.MeaningSongName, []string{"bài gì", "bai gi", "bài nào", "bai nao", "tên bài", "ten bai", "bài này tên", "nhạc gì", "nhac gi"}},
	{company.MeaningGoodbye, []string{"tạm biệt", "tam biet", "bye", "bai bai", "ngủ ngon", "ngu ngon", "đi ngủ", "di ngu", "về nha", "ve nha"}},
	{company.MeaningThanks, []string{"cảm ơn", "cám ơn", "cam on", "thanks", "thank", "tks"}},
	{company.MeaningSadness, []string{
		"buồn quá", "buon qua", "buồn ghê", "buồn thật", "đang buồn", "dang buon", "mệt quá", "met qua", "mệt ghê", "mệt mỏi",
		"cô đơn", "co don", "nhớ nhà", "nho nha", "chán quá", "chan qua", "muốn khóc", "muon khoc",
	}},
	{company.MeaningGreeting, []string{"chào", "chao", "hello", "helo", "hi", "alo", "hế lô", "he lo", "hey"}},
	{company.MeaningPraise, []string{
		"hay quá", "hay qua", "hay ghê", "hay ghe", "hay thật", "hay that", "hay thiệt", "hay vậy", "hay lắm", "hay lam", "quá hay",
		"tuyệt", "tuyet", "tuyệt vời", "đỉnh", "đã quá", "êm quá", "thích quá", "thich qua", "mê quá", "me qua",
	}},
}

var laughs = []string{"haha", "hihi", "hehe", "kkk", "=))", ":))", "🤣", "😂", "😄"}

// Understand looks for whole words, so that "hi" is not found in "nghi".
func (Company) Understand(text string) company.Meaning {
	lower := strings.ToLower(text)
	words := strings.FieldsFunc(lower, func(letter rune) bool { return !unicode.IsLetter(letter) && !unicode.IsMark(letter) })
	sentence := " " + strings.Join(words, " ") + " "
	for _, known := range understandings {
		if slices.ContainsFunc(known.phrases, func(phrase string) bool { return strings.Contains(sentence, " "+phrase+" ") }) {
			return known.meaning
		}
	}
	if slices.ContainsFunc(laughs, func(laugh string) bool { return strings.Contains(lower, laugh) }) {
		return company.MeaningLaughter
	}
	return company.MeaningUnclear
}
