package company

// Voice is the way a simulated guest talks. The words are chosen elsewhere.
type Voice string

const (
	VoiceWarm      Voice = "warm"
	VoiceLively    Voice = "lively"
	VoiceQuiet     Voice = "quiet"
	VoiceDreamy    Voice = "dreamy"
	VoiceKeenEar   Voice = "keen_ear"
	VoiceJoker     Voice = "joker"
	VoiceNostalgic Voice = "nostalgic"
	VoiceCurious   Voice = "curious"
)

var Voices = []Voice{
	VoiceWarm, VoiceLively, VoiceQuiet, VoiceDreamy, VoiceKeenEar, VoiceJoker, VoiceNostalgic, VoiceCurious,
}

// Cast says who the simulated guests are and how much each voice has to say.
type Cast struct {
	Voices []Voice // by guest
	Lines  map[Voice]map[Topic]int
	// Exchanges are what two guests can talk about with each other.
	Exchanges []Exchange
}

// character is how a guest with a certain voice behaves. Chances go from 0 to 1.
type character struct {
	talkative float64 // how easily this guest is the one who speaks
	loves     []Topic
	patience  float64 // 0 speaks at the earliest moment, 1 at the latest
	claps     float64
	sways     float64
	lights    float64
	flowers   float64 // how easily this guest is the one who throws a flower
}

// lovedTopic makes a guest much more likely to speak, but never the only one.
const lovedTopic = 4

var characters = map[Voice]character{
	VoiceWarm: {
		talkative: 1, loves: []Topic{TopicWelcome, TopicGreeting, TopicGoodbye, TopicComfort},
		patience: 0.4, claps: 0.8, sways: 0.4, lights: 0.5, flowers: 1,
	},
	VoiceLively: {
		talkative: 1.3, loves: []Topic{TopicSongEnd, TopicPraise},
		patience: 0, claps: 1, sways: 0.5, lights: 0.7, flowers: 1,
	},
	VoiceQuiet: {
		talkative: 0.4, loves: []Topic{TopicNodding},
		patience: 1, claps: 0.5, sways: 0.5, lights: 0.3, flowers: 0.3,
	},
	VoiceDreamy: {
		talkative: 0.8, loves: []Topic{TopicSongEnd},
		patience: 0.8, claps: 0.5, sways: 0.6, lights: 0.9, flowers: 2,
	},
	VoiceKeenEar: {
		talkative: 0.9, loves: []Topic{TopicSongName, TopicSongStart},
		patience: 0.5, claps: 0.7, sways: 0.2, lights: 0.2, flowers: 0.5,
	},
	VoiceJoker: {
		talkative: 1.2, loves: []Topic{TopicLaughter, TopicIdentity},
		patience: 0.2, claps: 0.8, sways: 0.3, lights: 0.6, flowers: 0.7,
	},
	VoiceNostalgic: {
		talkative: 0.8, loves: []Topic{TopicSongStart, TopicThanks},
		patience: 0.7, claps: 0.6, sways: 0.6, lights: 0.4, flowers: 2,
	},
	VoiceCurious: {
		talkative: 1, loves: []Topic{TopicSmallTalk, TopicThanks},
		patience: 0.3, claps: 0.7, sways: 0.3, lights: 0.5, flowers: 0.7,
	},
}

func (character character) eagerness(topic Topic) float64 {
	for _, loved := range character.loves {
		if loved == topic {
			return character.talkative * lovedTopic
		}
	}
	return character.talkative
}
