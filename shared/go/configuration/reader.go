// Package configuration reads settings from the environment and reports every
// problem at once, so an operator fixes one deploy instead of five.
package configuration

import (
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

type Reader struct {
	lookup   func(string) string
	problems []error
}

func NewReader(lookup func(string) string) *Reader {
	return &Reader{lookup: lookup}
}

func (reader *Reader) Required(name string) string {
	value := strings.TrimSpace(reader.lookup(name))
	if value == "" {
		reader.Reject(fmt.Errorf("%s is required", name))
	}
	return value
}

func (reader *Reader) Text(name, fallback string) string {
	if value := strings.TrimSpace(reader.lookup(name)); value != "" {
		return value
	}
	return fallback
}

func (reader *Reader) Integer(name string, fallback int) int {
	return parse(reader, name, fallback, strconv.Atoi)
}

func (reader *Reader) Duration(name string, fallback time.Duration) time.Duration {
	return parse(reader, name, fallback, time.ParseDuration)
}

func (reader *Reader) List(name string, fallback ...string) []string {
	var values []string
	for _, part := range strings.Split(reader.lookup(name), ",") {
		if trimmed := strings.TrimSpace(part); trimmed != "" {
			values = append(values, trimmed)
		}
	}
	if len(values) == 0 {
		return fallback
	}
	return values
}

func (reader *Reader) Reject(problem error) {
	reader.problems = append(reader.problems, problem)
}

func (reader *Reader) Err() error {
	return errors.Join(reader.problems...)
}

func parse[Value any](reader *Reader, name string, fallback Value, convert func(string) (Value, error)) Value {
	text := strings.TrimSpace(reader.lookup(name))
	if text == "" {
		return fallback
	}
	value, err := convert(text)
	if err != nil {
		reader.Reject(fmt.Errorf("%s: %w", name, err))
		return fallback
	}
	return value
}
