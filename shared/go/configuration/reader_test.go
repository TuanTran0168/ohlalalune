package configuration

import (
	"reflect"
	"strings"
	"testing"
	"time"
)

func readerOf(values map[string]string) *Reader {
	return NewReader(func(name string) string { return values[name] })
}

func TestReportsEveryProblemTogether(t *testing.T) {
	reader := readerOf(map[string]string{"PORT": "many", "DELAY": "soon"})
	reader.Required("DATABASE_URL")
	reader.Integer("PORT", 80)
	reader.Duration("DELAY", time.Second)
	message := reader.Err().Error()
	for _, name := range []string{"DATABASE_URL", "PORT", "DELAY"} {
		if !strings.Contains(message, name) {
			t.Errorf("%q does not mention %s", message, name)
		}
	}
}

func TestReadsValuesAndFallbacks(t *testing.T) {
	reader := readerOf(map[string]string{"BROKERS": "one:9092, two:9092,", "DELAY": "250ms"})
	if got := reader.List("BROKERS"); !reflect.DeepEqual(got, []string{"one:9092", "two:9092"}) {
		t.Errorf("brokers: %v", got)
	}
	if got := reader.Duration("DELAY", 0); got != 250*time.Millisecond {
		t.Errorf("delay: %v", got)
	}
	if got := reader.Integer("MISSING", 7); got != 7 {
		t.Errorf("fallback: %v", got)
	}
	if err := reader.Err(); err != nil {
		t.Error(err)
	}
}
