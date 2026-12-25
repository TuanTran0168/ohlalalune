package mail

import (
	"bufio"
	"errors"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	netmail "net/mail"
	"strings"
	"testing"
	"time"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/notice"
)

// serve pretends to be a mail server for one letter and returns what it was told.
func serve(t *testing.T, answerToRecipient string) (address string, received func() string) {
	t.Helper()
	listener, err := net.Listen("tcp", "127.0.0.1:0") //nolint:noctx // ends with the test
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = listener.Close() })
	done := make(chan string, 1)
	go func() {
		connection, err := listener.Accept()
		if err != nil {
			return
		}
		defer func() { _ = connection.Close() }()
		var heard strings.Builder
		say := func(line string) { _, _ = io.WriteString(connection, line+"\r\n") }
		say("220 pretended")
		lines, isLetter := bufio.NewScanner(connection), false
		for lines.Scan() {
			line := lines.Text()
			heard.WriteString(line + "\r\n")
			switch {
			case isLetter && line == ".":
				isLetter = false
				say("250 taken")
			case isLetter:
			case strings.HasPrefix(line, "RCPT"):
				say(answerToRecipient)
			case line == "DATA":
				isLetter = true
				say("354 go on")
			case line == "QUIT":
				say("221 bye")
				done <- heard.String()
				return
			default:
				say("250 fine")
			}
		}
		done <- heard.String()
	}()
	return listener.Addr().String(), func() string { return <-done }
}

func newPost(t *testing.T, address string) *Post {
	t.Helper()
	post, err := NewPost(Settings{ServerURL: "smtp://" + address, From: "Ohlalalune <house@example.org>", Origin: "https://lounge.example.org/"})
	if err != nil {
		t.Fatal(err)
	}
	return post
}

var reminder = application.Letter{
	NoticeID: "notice-1", Kind: notice.EveningReminder, ShowID: "show-1", ShowTitle: "Đêm <trăng> & sương", Address: "an@example.org",
	StartsAt: time.Date(2027, 1, 16, 13, 30, 0, 0, time.UTC), TimeZone: "Europe/Paris", OffCode: "off-1",
}

func TestALetterNamesTheHourOfTheReaderAndHowToEndLetters(t *testing.T) {
	address, received := serve(t, "250 fine")
	if err := newPost(t, address).Send(t.Context(), reminder); err != nil {
		t.Fatal(err)
	}
	_, letter, isFound := strings.Cut(received(), "DATA\r\n")
	if !isFound {
		t.Fatal("no letter came")
	}
	message, err := netmail.ReadMessage(strings.NewReader(letter))
	if err != nil {
		t.Fatal(err)
	}
	subject, _ := new(mime.WordDecoder).DecodeHeader(message.Header.Get("Subject"))
	if subject != "Sắp mở màn: Đêm <trăng> & sương" || message.Header.Get("Message-Id") != "<notice-1@example.org>" ||
		message.Header.Get("List-Unsubscribe") != "<https://lounge.example.org/notices/off#off-1>" {
		t.Errorf("subject %q, headers %v", subject, message.Header)
	}
	_, parameters, _ := mime.ParseMediaType(message.Header.Get("Content-Type"))
	parts := multipart.NewReader(message.Body, parameters["boundary"])
	for _, expected := range []string{"“Đêm <trăng> & sương”", "“Đêm &lt;trăng&gt; &amp; sương”"} {
		part, err := parts.NextRawPart()
		if err != nil {
			t.Fatal(err)
		}
		text, _ := io.ReadAll(quotedprintable.NewReader(part))
		for _, wanted := range []string{expected, "14:30 Thứ Bảy, 16/1/2027 (giờ Europe/Paris)", "https://lounge.example.org/shows/show-1", "/notices/off#off-1"} {
			if !strings.Contains(string(text), wanted) {
				t.Errorf("%q is missing in %s", wanted, text)
			}
		}
	}
}

func TestAServerThatIsBusyIsNotAMailboxThatIsGone(t *testing.T) {
	for answer, isFinal := range map[string]bool{"550 no such mailbox an@example.org": true, "451 later, an@example.org": false} {
		address, _ := serve(t, answer)
		err := newPost(t, address).Send(t.Context(), reminder)
		if err == nil || errors.Is(err, application.ErrMailRefused) != isFinal {
			t.Errorf("%s: %v", answer, err)
		}
		if strings.Contains(err.Error(), "an@example.org") {
			t.Errorf("the address would reach the log: %v", err)
		}
	}
}

func TestEveryKindHasWords(t *testing.T) {
	post := Post{Origin: "https://lounge.example.org"}
	for _, kind := range notice.EveryKind {
		letter := reminder
		letter.Kind = kind
		written, isKnown := post.contentOf(letter)
		if !isKnown || strings.Contains(written.Text+written.Subject, "%!") {
			t.Errorf("%s: %+v", kind, written)
		}
	}
	if code := contentOfCode("012345"); !strings.Contains(code.Subject, "012345") || strings.Contains(code.Text, "%!") {
		t.Errorf("%+v", code)
	}
}

func TestSettingsThatCannotWork(t *testing.T) {
	for name, settings := range map[string]Settings{
		"no port":        {ServerURL: "smtp://user:secret@host", From: "a@example.org", Origin: "https://x"},
		"unknown scheme": {ServerURL: "https://user:secret@host:1", From: "a@example.org", Origin: "https://x"},
		"no sender":      {ServerURL: "smtp://host:1", Origin: "https://x"},
		"no origin":      {ServerURL: "smtp://host:1", From: "a@example.org"},
	} {
		if _, err := NewPost(settings); err == nil || strings.Contains(err.Error(), "secret") {
			t.Errorf("%s: %v", name, err)
		}
	}
}
