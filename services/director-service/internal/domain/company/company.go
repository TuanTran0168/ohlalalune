// Package company decides what simulated guests do in a music room. They are
// company for somebody who listens alone, and they never pretend to be people.
package company

import (
	"errors"
	"math/rand/v2"
	"time"
)

// MaximumSeats is the most guests a room may be filled up to.
const MaximumSeats = 60

var ErrInvalidSeats = errors.New("a room can be filled up with 0 to 60 guests")

func CheckSeats(seats int) error {
	if seats < 0 || seats > MaximumSeats {
		return ErrInvalidSeats
	}
	return nil
}

// Wanted is how many simulated guests a room needs. They give way to people. One
// of them always stays, because only from inside is it seen when people leave.
func Wanted(seats, people int) int {
	return max(min(seats, 1), seats-people)
}

const (
	firstWait       = time.Second
	longestWait     = 30 * time.Second
	mostWaitDoubles = 5
)

// WaitBefore says how long a guest who was turned away waits before the next
// try. The guests of one room come back one after the other.
func WaitBefore(failures, guest int) time.Duration {
	longest := min(firstWait<<min(failures, mostWaitDoubles), longestWait)
	return longest/2 + longest/2*time.Duration(guest)/MaximumSeats
}

type Gesture string

// The names are those of contracts/gestures.json.
const (
	Clap       Gesture = "clap"
	Sway       Gesture = "sway"
	PhoneLight Gesture = "phone_light"
	TossFlower Gesture = "toss_flower"
)

// Lasts tells whether a gesture goes on until the song ends.
func (gesture Gesture) Lasts() bool { return gesture == Sway || gesture == PhoneLight }

// Topic is what a simulated guest talks about. The words are chosen elsewhere.
type Topic string

const (
	TopicWelcome   Topic = "welcome"
	TopicSongStart Topic = "song_start"
	TopicSongEnd   Topic = "song_end"
	TopicSmallTalk Topic = "small_talk"
	TopicGreeting  Topic = "greeting"
	TopicSongName  Topic = "song_name"
	TopicThanks    Topic = "thanks"
	TopicGoodbye   Topic = "goodbye"
	TopicLaughter  Topic = "laughter"
	TopicNodding   Topic = "nodding"
	TopicPraise    Topic = "praise"
	TopicComfort   Topic = "comfort"
	TopicIdentity  Topic = "identity"

	// TopicSignature is the one line that only this guest says.
	TopicSignature Topic = "signature"
	// TopicExchange is a turn of two guests who talk with each other.
	TopicExchange Topic = "exchange"
)

// Topics are those that every voice has lines about.
var Topics = []Topic{
	TopicWelcome, TopicSongStart, TopicSongEnd, TopicSmallTalk,
	TopicGreeting, TopicSongName, TopicThanks, TopicGoodbye, TopicLaughter, TopicNodding,
	TopicPraise, TopicComfort, TopicIdentity,
}

// Act is one thing one guest does after a short while. It is either a gesture or
// a line about a topic.
type Act struct {
	Guest   int
	After   time.Duration
	Gesture Gesture
	Times   int // how often a gesture is repeated
	Topic   Topic
	Line    int // which of the lines that the voice of the guest has about the topic, or which exchange
	Turn    int // how far the exchange is
	Partner int // the other guest of the exchange
}

const (
	// quietAfterTalk leaves the conversation to the people in the room.
	quietAfterTalk = 12 * time.Second
	// answersApart keeps one lively person from getting an answer to every word.
	answersApart = 4 * time.Second

	shortestSilence = 45 * time.Second
	longestSilence  = 100 * time.Second

	lightSongs  = 0.35
	talkAtStart = 0.5
	talkAtEnd   = 0.6
	noddingAlso = 0.25 // somebody agrees although people talk with each other

	signing = 0.5 // a long silence is broken with a signature

	fewestClaps       = 8
	mostClaps         = 18
	mostFlowers       = 3
	oneInFlowerGuests = 6

	partyStream uint64 = 60
)

// Party is the company in one room. It is told what happens and answers with
// what the simulated guests do. It is used by one goroutine.
type Party struct {
	random *rand.Rand
	voices []Voice
	lines  map[Voice]map[Topic]*deck
	signed map[int]bool // who has said the signature to those who listen now
	guests []int
	people int

	exchanges []Exchange
	told      map[int]bool // the exchanges that those who listen now have heard
	talk      *talk        // nil unless two guests talk with each other
	isSong    bool
	lastSay   int // the guest who talked last

	quietUntil  time.Time
	answerAfter time.Time
	smallTalkAt time.Time
}

func NewParty(seed uint64, cast Cast) *Party {
	lines := map[Voice]map[Topic]*deck{}
	for voice, counts := range cast.Lines {
		lines[voice] = map[Topic]*deck{}
		for topic, count := range counts {
			lines[voice][topic] = &deck{size: count}
		}
	}
	return &Party{
		random: rand.New(rand.NewPCG(seed, partyStream)),
		voices: cast.Voices, lines: lines, signed: map[int]bool{}, lastSay: -1,
		exchanges: cast.Exchanges, told: map[int]bool{},
	}
}

func (party *Party) People() int { return party.people }

// Enters lets a guest join in with the song that is playing.
func (party *Party) Enters(guest int) []Act {
	party.guests = append(party.guests, guest)
	if party.isSong && party.happens(party.characterOf(guest).sways) {
		return []Act{{Guest: guest, After: party.between(2*time.Second, 10*time.Second), Gesture: Sway, Times: 1}}
	}
	return nil
}

func (party *Party) Leaves(guest int) {
	kept := party.guests[:0]
	for _, present := range party.guests {
		if present != guest {
			kept = append(kept, present)
		}
	}
	party.guests = kept
	if party.talk != nil && party.talk.includes(guest) {
		party.talk = nil
	}
}

// PeopleAre is told how many real people are in the room, as often as it is known.
func (party *Party) PeopleAre(people int, now time.Time) []Act {
	hasSomebodyCome := people > party.people
	wasAlone := party.people == 0
	party.people = people
	if !hasSomebodyCome {
		return nil
	}
	if wasAlone {
		clear(party.signed)
		clear(party.told)
		party.smallTalkAt = now.Add(party.between(shortestSilence, longestSilence))
	}
	return party.remark(TopicWelcome, now, 3*time.Second, 6*time.Second)
}

func (party *Party) SongStarts(now time.Time) (acts []Act) {
	party.isSong = true
	hasLights := party.happens(lightSongs)
	for _, guest := range party.guests {
		character := party.characterOf(guest)
		if party.happens(character.sways) {
			acts = append(acts, Act{Guest: guest, After: party.between(4*time.Second, 20*time.Second), Gesture: Sway, Times: 1})
		}
		if hasLights && party.happens(character.lights) {
			acts = append(acts, Act{Guest: guest, After: party.between(15*time.Second, 40*time.Second), Gesture: PhoneLight, Times: 1})
		}
	}
	if party.happens(talkAtStart) {
		acts = append(acts, party.remark(TopicSongStart, now, 6*time.Second, 15*time.Second)...)
	}
	return acts
}

func (party *Party) SongEnds(now time.Time) (acts []Act) {
	party.isSong = false
	for _, guest := range party.guests {
		if party.happens(party.characterOf(guest).claps) {
			claps := fewestClaps + party.random.IntN(mostClaps-fewestClaps)
			acts = append(acts, Act{Guest: guest, After: party.between(0, 1200*time.Millisecond), Gesture: Clap, Times: claps})
		}
	}
	flowers := min(mostFlowers, (len(party.guests)+oneInFlowerGuests-1)/oneInFlowerGuests)
	for range flowers {
		giver := party.pick(func(guest int) float64 { return party.characterOf(guest).flowers })
		acts = append(acts, Act{Guest: giver, After: party.between(time.Second, 4*time.Second), Gesture: TossFlower, Times: 1})
	}
	if party.happens(talkAtEnd) {
		acts = append(acts, party.remark(TopicSongEnd, now, 2*time.Second, 5*time.Second)...)
	}
	return acts
}

// Meaning is what a person said, as far as a simulated guest understands it.
type Meaning string

const (
	MeaningUnclear  Meaning = "unclear"
	MeaningGreeting Meaning = "greeting"
	MeaningSongName Meaning = "song_name"
	MeaningThanks   Meaning = "thanks"
	MeaningGoodbye  Meaning = "goodbye"
	MeaningLaughter Meaning = "laughter"
	MeaningPraise   Meaning = "praise"
	MeaningSadness  Meaning = "sadness"
	// MeaningIdentity asks whether somebody is a person.
	MeaningIdentity Meaning = "identity"
)

var answers = map[Meaning]Topic{
	MeaningGreeting: TopicGreeting, MeaningSongName: TopicSongName, MeaningThanks: TopicThanks,
	MeaningGoodbye: TopicGoodbye, MeaningLaughter: TopicLaughter, MeaningUnclear: TopicNodding,
	MeaningPraise: TopicPraise, MeaningSadness: TopicComfort, MeaningIdentity: TopicIdentity,
}

// PersonSays lets one guest answer. What needs no answer gets one when somebody
// is alone; several people talk with each other. Whatever two simulated guests
// were talking about ends here.
func (party *Party) PersonSays(meaning Meaning, now time.Time) []Act {
	party.talk = nil
	party.beQuiet(now)
	topic := answers[meaning]
	if topic == TopicSongName && !party.isSong {
		topic = TopicNodding
	}
	needsNoAnswer := topic == TopicNodding || topic == TopicPraise
	if now.Before(party.answerAfter) && topic != TopicIdentity {
		return nil
	}
	if needsNoAnswer && party.people > 1 && !party.happens(noddingAlso) {
		return nil
	}
	party.answerAfter = now.Add(answersApart)
	return party.say(topic, now, 2*time.Second, 5*time.Second)
}

// Idle is asked about every second. It breaks a long silence and goes on with
// what two guests are talking about.
func (party *Party) Idle(now time.Time) []Act {
	if party.talk != nil {
		return party.nextTurn(now)
	}
	if now.Before(party.smallTalkAt) || now.Before(party.quietUntil) {
		return nil
	}
	if party.people > 0 && party.happens(exchanging) {
		if acts := party.startTalk(now); len(acts) > 0 {
			return acts
		}
	}
	return party.remark(TopicSmallTalk, now, 0, 2*time.Second)
}

// remark is something nobody asked for, so it waits for a quiet moment.
func (party *Party) remark(topic Topic, now time.Time, earliest, latest time.Duration) []Act {
	if now.Before(party.quietUntil) {
		return nil
	}
	return party.say(topic, now, earliest, latest)
}

func (party *Party) say(topic Topic, now time.Time, earliest, latest time.Duration) []Act {
	if party.people == 0 || len(party.guests) == 0 {
		return nil // nobody would read it
	}
	speaker := party.pick(func(guest int) float64 {
		if guest == party.lastSay && len(party.guests) > 1 {
			return 0
		}
		return party.characterOf(guest).eagerness(topic)
	})
	party.lastSay = speaker
	after := party.patiently(speaker, earliest, latest)
	party.beQuiet(now.Add(after))
	topic, line := party.choose(speaker, topic)
	return []Act{{Guest: speaker, After: after, Topic: topic, Line: line}}
}

func (party *Party) choose(speaker int, topic Topic) (Topic, int) {
	if topic == TopicSmallTalk && !party.signed[speaker] && party.happens(signing) {
		party.signed[speaker] = true
		return TopicSignature, 0
	}
	return topic, party.lines[party.voiceOf(speaker)][topic].draw(party.random)
}

// patiently leaves half of the delay to chance and half to the character.
func (party *Party) patiently(speaker int, earliest, latest time.Duration) time.Duration {
	half := (latest - earliest) / 2
	patience := time.Duration(float64(half) * party.characterOf(speaker).patience)
	return earliest + patience + party.between(0, half)
}

func (party *Party) beQuiet(from time.Time) {
	party.quietUntil = from.Add(quietAfterTalk)
	party.smallTalkAt = from.Add(party.between(shortestSilence, longestSilence))
}

func (party *Party) voiceOf(guest int) Voice { return party.voices[guest%len(party.voices)] }

func (party *Party) characterOf(guest int) character { return characters[party.voiceOf(guest)] }

// pick prefers guests with a high weight. At least one weight must be above 0.
func (party *Party) pick(weightOf func(guest int) float64) int {
	total := 0.0
	for _, guest := range party.guests {
		total += weightOf(guest)
	}
	left, picked := party.random.Float64()*total, party.guests[0]
	for _, guest := range party.guests {
		weight := weightOf(guest)
		if weight == 0 {
			continue
		}
		picked = guest
		if left -= weight; left < 0 {
			break
		}
	}
	return picked
}

func (party *Party) happens(chance float64) bool { return party.random.Float64() < chance }

func (party *Party) between(earliest, latest time.Duration) time.Duration {
	return earliest + time.Duration(party.random.Int64N(int64(latest-earliest)))
}

// deck gives every line once before any of them comes back.
type deck struct {
	size      int
	remaining []int
}

func (deck *deck) draw(random *rand.Rand) int {
	if len(deck.remaining) == 0 {
		deck.remaining = random.Perm(deck.size)
	}
	last := len(deck.remaining) - 1
	line := deck.remaining[last]
	deck.remaining = deck.remaining[:last]
	return line
}
