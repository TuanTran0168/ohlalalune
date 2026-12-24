package httpapi

import (
	"strings"
	"time"
	"unicode/utf8"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/show"
)

const (
	calendarTime      = "20060102T150405Z"
	calendarLineBytes = 73 // RFC 5545 allows 75, and a folded line starts with a space
	calendarReminder  = "-PT15M"
)

var calendarEscapes = strings.NewReplacer(`\`, `\\`, ";", `\;`, ",", `\,`, "\r", "", "\n", `\n`)

func calendar(timeline show.Timeline, now time.Time) string {
	title := calendarEscapes.Replace(timeline.Title)
	lines := []string{
		"BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//ohlalalune//lounge//VI", "METHOD:PUBLISH",
		"BEGIN:VEVENT",
		"UID:" + timeline.ShowID + "@ohlalalune",
		"DTSTAMP:" + now.UTC().Format(calendarTime),
		"DTSTART:" + timeline.StartsAt.UTC().Format(calendarTime),
		"DTEND:" + timeline.EndsAt().UTC().Format(calendarTime),
		"SUMMARY:" + title,
		"BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:" + title, "TRIGGER:" + calendarReminder, "END:VALARM",
		"END:VEVENT", "END:VCALENDAR",
	}
	var file strings.Builder
	for _, line := range lines {
		for len(line) > calendarLineBytes {
			cut := calendarLineBytes
			for !utf8.RuneStart(line[cut]) {
				cut--
			}
			file.WriteString(line[:cut] + "\r\n ")
			line = line[cut:]
		}
		file.WriteString(line + "\r\n")
	}
	return file.String()
}
