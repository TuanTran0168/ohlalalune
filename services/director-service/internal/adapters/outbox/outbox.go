// Package outbox is what the database and the broker agree on, so that neither
// adapter has to know the other.
package outbox

import "context"

type Message struct {
	ID      int64
	Topic   string
	Key     string
	Payload []byte // nil removes the key
}

// Publisher returns only after every message is stored by the broker.
type Publisher interface {
	Publish(ctx context.Context, messages []Message) error
}
