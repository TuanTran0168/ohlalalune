package contracts

// The braces are Redis Cluster hash tags: every key of one show lives on one
// node, so a script may use several of them together.

func PulseChannel(showID string) string { return "pulse:{" + showID + "}" }

func PresenceKey(showID, areaID string) string { return "presence:{" + showID + "}:" + areaID }

func AreaCountKey(showID string) string { return "area-count:{" + showID + "}" }

func ArchivedChatKey(chatMessageID string) string { return "chat:" + chatMessageID }

const InstancesKey = "instances:realtime"

type ArchivedChat struct {
	ShowID string    `json:"showId"`
	Entry  ChatEntry `json:"entry"`
}

type InstanceStatus struct {
	InstanceID             string  `json:"instanceId"`
	Connections            int64   `json:"connections"`
	MessagesPerSecond      float64 `json:"messagesPerSecond"`
	DriftP95Milliseconds   int64   `json:"driftP95Milliseconds"`
	LoadLevel              int     `json:"loadLevel"`
	ReportedAtMilliseconds int64   `json:"reportedAtMilliseconds"`
}
