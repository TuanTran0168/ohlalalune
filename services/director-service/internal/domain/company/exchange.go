package company

import "time"

const (
	exchanging = 0.45 // a long silence is broken by two guests instead of one

	// A turn leaves enough time to read the one before.
	shortestTurn = 4 * time.Second
	longestTurn  = 8 * time.Second
)

// Exchange lists the voices that speak, turn by turn. A voice stays with the
// same guest from the first turn to the last.
type Exchange []Voice

// talk is an exchange that is going on. Only the next turn is ever planned, so
// that nothing is said any more once a person has spoken.
type talk struct {
	exchange int
	turn     int
	speakers map[Voice]int
	nextAt   time.Time
}

// startTalk returns nothing when those who are here have nothing new to tell.
func (party *Party) startTalk(now time.Time) []Act {
	present := map[Voice][]int{}
	for _, guest := range party.guests {
		present[party.voiceOf(guest)] = append(present[party.voiceOf(guest)], guest)
	}
	var possible []int
	for number, exchange := range party.exchanges {
		if !party.told[number] && canPlay(exchange, present) {
			possible = append(possible, number)
		}
	}
	if len(possible) == 0 {
		return nil
	}
	chosen := possible[party.random.IntN(len(possible))]
	party.told[chosen] = true
	party.talk = &talk{exchange: chosen, speakers: map[Voice]int{}}
	for _, voice := range party.exchanges[chosen] {
		if _, hasSpeaker := party.talk.speakers[voice]; !hasSpeaker {
			party.talk.speakers[voice] = present[voice][party.random.IntN(len(present[voice]))]
		}
	}
	return party.nextTurn(now)
}

func canPlay(exchange Exchange, present map[Voice][]int) bool {
	for _, voice := range exchange {
		if len(present[voice]) == 0 {
			return false
		}
	}
	return len(exchange) > 0
}

func (party *Party) nextTurn(now time.Time) []Act {
	talk := party.talk
	if now.Before(talk.nextAt) {
		return nil
	}
	if party.people == 0 {
		party.talk = nil
		return nil
	}
	exchange := party.exchanges[talk.exchange]
	speaker := talk.speakers[exchange[talk.turn]]
	act := Act{Guest: speaker, Partner: talk.partnerOf(speaker), Topic: TopicExchange, Line: talk.exchange, Turn: talk.turn}
	party.lastSay = speaker
	party.beQuiet(now)
	talk.turn++
	if talk.turn == len(exchange) {
		party.talk = nil
	} else {
		talk.nextAt = now.Add(party.patiently(talk.speakers[exchange[talk.turn]], shortestTurn, longestTurn))
	}
	return []Act{act}
}

func (talk *talk) partnerOf(speaker int) int {
	for _, guest := range talk.speakers {
		if guest != speaker {
			return guest
		}
	}
	return speaker
}

func (talk *talk) includes(guest int) bool {
	for _, speaker := range talk.speakers {
		if speaker == guest {
			return true
		}
	}
	return false
}
