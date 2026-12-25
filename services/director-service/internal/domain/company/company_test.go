package company

import (
	"slices"
	"testing"
	"time"
)

var evening = time.Date(2026, 12, 25, 20, 0, 0, 0, time.UTC)

const lineCount = 5

func newParty(guests int) *Party {
	counts := map[Topic]int{}
	for _, topic := range Topics {
		counts[topic] = lineCount
	}
	party := NewParty(1, counts)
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
	party := newParty(5)
	party.PeopleAre(1, evening)
	var lines []int
	var spokenAt []time.Time
	for now := evening; len(lines) < lineCount; now = now.Add(time.Second) {
		for _, act := range party.Idle(now) {
			lines, spokenAt = append(lines, act.Line), append(spokenAt, now)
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
