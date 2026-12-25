package company

import (
	"maps"
	"slices"
	"testing"
	"time"
)

var evening = time.Date(2026, 12, 25, 20, 0, 0, 0, time.UTC)

const lineCount = 5

func castOf(voices ...Voice) Cast {
	cast := Cast{Voices: voices, Lines: map[Voice]map[Topic]int{}}
	for _, voice := range voices {
		cast.Lines[voice] = map[Topic]int{}
		for _, topic := range Topics {
			cast.Lines[voice][topic] = lineCount
		}
	}
	return cast
}

func newParty(guests int) *Party {
	party := NewParty(1, castOf(Voices...))
	for guest := range guests {
		party.Enters(guest)
	}
	return party
}

func spoken(acts []Act) (topics []Topic) {
	for _, act := range acts {
		if act.Topic != "" {
			topics = append(topics, act.Topic)
		}
	}
	return topics
}

func TestSimulatedGuestsGiveWayToPeople(t *testing.T) {
	for _, test := range []struct{ seats, people, wanted int }{
		{0, 0, 0}, {0, 7, 0}, {20, 0, 20}, {20, 3, 17}, {20, 19, 1}, {20, 20, 1}, {20, 500, 1},
	} {
		if got := Wanted(test.seats, test.people); got != test.wanted {
			t.Errorf("%d seats and %d people need %d, not %d", test.seats, test.people, test.wanted, got)
		}
	}
	for seats, isValid := range map[int]bool{-1: false, 0: true, MaximumSeats: true, MaximumSeats + 1: false} {
		if (CheckSeats(seats) == nil) != isValid {
			t.Errorf("%d seats", seats)
		}
	}
}

func TestGuestsWhoAreTurnedAwayComeBackOneByOne(t *testing.T) {
	if first, later := WaitBefore(0, 0), WaitBefore(9, 0); first != firstWait/2 || later != longestWait/2 {
		t.Errorf("%v, then %v", first, later)
	}
	if one, other := WaitBefore(3, 1), WaitBefore(3, 2); one >= other || other > longestWait {
		t.Errorf("%v and %v", one, other)
	}
}

func TestNobodyTalksInARoomWithoutPeople(t *testing.T) {
	party, now := newParty(30), evening
	claps := 0
	for range 200 {
		now = now.Add(3 * time.Minute)
		acts := slices.Concat(party.SongStarts(now), party.Idle(now), party.SongEnds(now), party.PeopleAre(0, now))
		if topics := spoken(acts); len(topics) > 0 {
			t.Fatalf("somebody said %v to nobody", topics)
		}
		for _, act := range acts {
			if act.Gesture == Clap {
				claps++
			}
		}
	}
	if average := claps / 200; average < 15 || average > 27 {
		t.Errorf("%d of 30 guests clap after a song", average)
	}
}

func TestSomebodyWhoComesInIsWelcomedOnce(t *testing.T) {
	party := newParty(5)
	if topics := spoken(party.PeopleAre(1, evening)); !slices.Equal(topics, []Topic{TopicWelcome}) {
		t.Fatal(topics)
	}
	if topics := spoken(slices.Concat(party.PeopleAre(1, evening), party.PeopleAre(2, evening), party.PeopleAre(1, evening))); len(topics) > 0 {
		t.Errorf("right after that: %v", topics)
	}
	if topics := spoken(party.PeopleAre(3, evening.Add(time.Minute))); len(topics) != 1 {
		t.Errorf("a minute later: %v", topics)
	}
}

func TestAPersonIsAnsweredAndNotTalkedOver(t *testing.T) {
	party := newParty(5)
	party.PeopleAre(1, evening)
	now := evening.Add(time.Minute)
	if topics := spoken(party.PersonSays(MeaningGreeting, now)); !slices.Equal(topics, []Topic{TopicGreeting}) {
		t.Fatal(topics)
	}
	if topics := spoken(party.PersonSays(MeaningThanks, now.Add(time.Second))); len(topics) > 0 {
		t.Errorf("every word gets an answer: %v", topics)
	}
	for second := range 12 {
		at := now.Add(time.Duration(second) * time.Second)
		if topics := spoken(slices.Concat(party.SongEnds(at), party.SongStarts(at), party.Idle(at))); len(topics) > 0 {
			t.Fatalf("somebody talked over it after %d seconds: %v", second, topics)
		}
	}
	// Between two songs there is no title to tell.
	party.SongEnds(now.Add(time.Minute))
	if topics := spoken(party.PersonSays(MeaningSongName, now.Add(2*time.Minute))); !slices.Equal(topics, []Topic{TopicNodding}) {
		t.Error(topics)
	}
	party.SongStarts(now.Add(3 * time.Minute))
	if topics := spoken(party.PersonSays(MeaningSongName, now.Add(4*time.Minute))); !slices.Equal(topics, []Topic{TopicSongName}) {
		t.Error(topics)
	}
}

func TestPeopleWhoTalkWithEachOtherAreLeftAlone(t *testing.T) {
	party, now, answers := newParty(5), evening, 0
	party.PeopleAre(3, now)
	for range 100 {
		now = now.Add(time.Minute)
		answers += len(spoken(party.PersonSays(MeaningUnclear, now)))
	}
	if answers < 10 || answers > 40 {
		t.Errorf("%d of 100 unclear messages were answered", answers)
	}
}

func TestASilenceIsBrokenWithoutRepeatingALine(t *testing.T) {
	party := NewParty(1, castOf(VoiceWarm))
	party.Enters(0)
	party.PeopleAre(1, evening)
	var lines []int
	var spokenAt []time.Time
	for now := evening; len(lines) < lineCount; now = now.Add(time.Second) {
		for _, act := range party.Idle(now) {
			spokenAt = append(spokenAt, now)
			if act.Topic == TopicSmallTalk {
				lines = append(lines, act.Line)
			}
		}
	}
	for index := 1; index < len(spokenAt); index++ {
		if silence := spokenAt[index].Sub(spokenAt[index-1]); silence < shortestSilence || silence > longestSilence+3*time.Second {
			t.Errorf("a silence of %v", silence)
		}
	}
	slices.Sort(lines)
	if !slices.Equal(lines, []int{0, 1, 2, 3, 4}) {
		t.Errorf("lines %v", lines)
	}
}

func TestOnlyThoseWhoAreThereDoSomething(t *testing.T) {
	party := newParty(3)
	party.Leaves(1)
	party.PeopleAre(1, evening)
	for minute := range 50 {
		now := evening.Add(time.Duration(minute) * time.Minute)
		for _, act := range slices.Concat(party.SongStarts(now), party.SongEnds(now), party.Idle(now)) {
			if act.Guest == 1 {
				t.Fatalf("a guest who left: %+v", act)
			}
		}
	}
	party.Leaves(0)
	party.Leaves(2)
	if acts := slices.Concat(party.SongStarts(evening), party.SongEnds(evening), party.PersonSays(MeaningGreeting, evening)); len(acts) > 0 {
		t.Errorf("an empty room: %+v", acts)
	}
}

func TestEveryVoiceHasACharacter(t *testing.T) {
	for _, voice := range Voices {
		character, isKnown := characters[voice]
		if !isKnown || character.talkative <= 0 || character.flowers <= 0 || len(character.loves) == 0 {
			t.Errorf("%s: %+v", voice, character)
		}
	}
	if len(characters) != len(Voices) {
		t.Errorf("%d characters for %d voices", len(characters), len(Voices))
	}
}

func TestCharactersShowInWhatGuestsDo(t *testing.T) {
	party := newParty(len(Voices))
	party.PeopleAre(1, evening)
	greeted, claps := map[Voice]int{}, map[Voice]int{}
	now, last := evening, -1
	for range 1000 {
		now = now.Add(time.Minute)
		for _, act := range party.PersonSays(MeaningGreeting, now) {
			if act.Guest == last {
				t.Fatal("the same guest twice in a row")
			}
			last = act.Guest
			greeted[Voices[act.Guest]]++
		}
		for _, act := range party.SongEnds(now) {
			if act.Gesture == Clap {
				claps[Voices[act.Guest]]++
			}
		}
	}
	for _, voice := range Voices {
		if greeted[voice] == 0 {
			t.Errorf("the %s guest never greets", voice)
		}
		if voice != VoiceWarm && greeted[voice] >= greeted[VoiceWarm] {
			t.Errorf("the %s guest greets %d times, the warm one %d", voice, greeted[voice], greeted[VoiceWarm])
		}
	}
	if claps[VoiceLively] != 1000 || claps[VoiceQuiet] > 600 {
		t.Errorf("claps: %v", claps)
	}
}

func TestAQuietGuestTakesMoreTimeThanALivelyOne(t *testing.T) {
	const earliest, latest = 2 * time.Second, 6 * time.Second
	party := NewParty(1, castOf(VoiceLively, VoiceQuiet))
	for range 100 {
		lively, quiet := party.patiently(0, earliest, latest), party.patiently(1, earliest, latest)
		if lively < earliest || lively >= quiet || quiet > latest {
			t.Fatalf("%v and %v", lively, quiet)
		}
	}
}

func TestASignatureIsSaidOnceToTheSameListener(t *testing.T) {
	party := newParty(4)
	signatures := func(from time.Time) map[int]int {
		said := map[int]int{}
		for minute := range 100 {
			for _, act := range party.Idle(from.Add(time.Duration(minute) * 3 * time.Minute)) {
				if act.Topic == TopicSignature {
					said[act.Guest]++
				}
			}
		}
		return said
	}
	for visit := range 2 {
		arrival := evening.Add(time.Duration(visit) * 24 * time.Hour)
		party.PeopleAre(1, arrival)
		said := signatures(arrival)
		if len(said) != 4 || slices.Max(slices.Collect(maps.Values(said))) != 1 {
			t.Errorf("visit %d: %v", visit, said)
		}
		party.PeopleAre(0, arrival.Add(12*time.Hour))
	}
}

func TestWhoAsksForAPersonAlwaysGetsAnAnswer(t *testing.T) {
	party := newParty(5)
	party.PeopleAre(3, evening)
	now := evening.Add(time.Minute)
	party.PersonSays(MeaningGreeting, now)
	if topics := spoken(party.PersonSays(MeaningIdentity, now.Add(time.Second))); !slices.Equal(topics, []Topic{TopicIdentity}) {
		t.Error(topics)
	}
}

var twoExchanges = []Exchange{
	{VoiceWarm, VoiceQuiet, VoiceWarm, VoiceQuiet},
	{VoiceJoker, VoiceCurious},
}

func partyWithExchanges(voices ...Voice) *Party {
	cast := castOf(voices...)
	cast.Exchanges = twoExchanges
	party := NewParty(1, cast)
	for guest := range voices {
		party.Enters(guest)
	}
	return party
}

// untilTheyTalk returns the first turn and when it was said.
func untilTheyTalk(t *testing.T, party *Party, from time.Time) (Act, time.Time) {
	t.Helper()
	for now := from; now.Before(from.Add(2 * time.Hour)); now = now.Add(time.Second) {
		for _, act := range party.Idle(now) {
			if act.Topic == TopicExchange {
				return act, now
			}
		}
	}
	t.Fatal("they never talk with each other")
	return Act{}, from
}

func TestTwoGuestsTakeTurns(t *testing.T) {
	party := partyWithExchanges(VoiceWarm, VoiceQuiet, VoiceWarm)
	party.PeopleAre(1, evening)
	first, saidAt := untilTheyTalk(t, party, evening)
	if first.Line != 0 || first.Turn != 0 || first.Partner != 1 || first.Guest == 1 {
		t.Fatalf("%+v", first)
	}
	for turn := 1; turn < len(twoExchanges[0]); {
		now := saidAt.Add(time.Second)
		for ; now.Before(saidAt.Add(longestTurn + 2*time.Second)); now = now.Add(time.Second) {
			// A song that starts does not make others talk over them.
			if topics := spoken(party.SongStarts(now)); len(topics) > 0 {
				t.Fatalf("somebody interrupts with %v", topics)
			}
			acts := party.Idle(now)
			if len(acts) == 0 {
				continue
			}
			speaker, partner := first.Guest, first.Partner
			if turn%2 == 1 {
				speaker, partner = partner, speaker
			}
			if want := (Act{Guest: speaker, Partner: partner, Topic: TopicExchange, Turn: turn}); acts[0] != want {
				t.Fatalf("%+v instead of %+v", acts[0], want)
			}
			break
		}
		if pause := now.Sub(saidAt); pause < shortestTurn || pause > longestTurn+time.Second {
			t.Errorf("turn %d comes after %v", turn, pause)
		}
		saidAt, turn = now, turn+1
	}
	for second := range int(shortestSilence / time.Second) {
		if acts := party.Idle(saidAt.Add(time.Duration(second) * time.Second)); len(acts) > 0 {
			t.Fatalf("no silence after it: %+v", acts)
		}
	}
}

func TestAnExchangeEndsWhenItIsNoLongerWanted(t *testing.T) {
	for name, interrupt := range map[string]func(*Party, time.Time){
		"a person speaks":    func(party *Party, now time.Time) { party.PersonSays(MeaningThanks, now) },
		"one of them leaves": func(party *Party, _ time.Time) { party.Leaves(1) },
		"nobody listens":     func(party *Party, now time.Time) { party.PeopleAre(0, now) },
	} {
		party := partyWithExchanges(VoiceWarm, VoiceQuiet)
		party.PeopleAre(1, evening)
		_, saidAt := untilTheyTalk(t, party, evening)
		interrupt(party, saidAt)
		for second := range 30 {
			if topics := spoken(party.Idle(saidAt.Add(time.Duration(second) * time.Second))); len(topics) > 0 {
				t.Errorf("%s, and still: %v", name, topics)
			}
		}
	}
}

func TestAnExchangeIsToldOnceAndNeedsBothVoices(t *testing.T) {
	party := partyWithExchanges(VoiceWarm, VoiceQuiet, VoiceJoker)
	for visit := range 2 {
		arrival := evening.Add(time.Duration(visit) * 24 * time.Hour)
		party.PeopleAre(1, arrival)
		started := map[int]int{}
		for second := range int((6 * time.Hour).Seconds()) {
			for _, act := range party.Idle(arrival.Add(time.Duration(second) * time.Second)) {
				if act.Topic == TopicExchange && act.Turn == 0 {
					started[act.Line]++
				}
			}
		}
		if !maps.Equal(started, map[int]int{0: 1}) {
			t.Errorf("visit %d: %v", visit, started)
		}
		party.PeopleAre(0, arrival.Add(12*time.Hour))
	}
}
