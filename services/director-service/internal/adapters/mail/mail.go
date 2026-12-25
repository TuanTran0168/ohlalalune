// Package mail writes letters and hands them to a mail server over SMTP, which
// every provider speaks.
package mail

import (
	"bytes"
	"context"
	"crypto/tls"
	_ "embed"
	"errors"
	"fmt"
	htmltemplate "html/template"
	"io"
	"mime"
	"mime/multipart"
	"mime/quotedprintable"
	"net"
	netmail "net/mail"
	"net/smtp"
	"net/textproto"
	"net/url"
	"strings"
	texttemplate "text/template"
	"time"
	_ "time/tzdata" // the image of the service has no list of time zones

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
)

const (
	// sendLimit is shorter than what a browser waits for the answer about its code.
	sendLimit = 6 * time.Second
	// Answers from 500 on are final, those before ask to try again.
	firstFinalCode = 500

	schemePlain  = "smtp"
	schemeSecure = "smtps" // encrypted from the first byte
)

var (
	//go:embed letter.html
	htmlSource string
	//go:embed letter.txt
	textSource string

	htmlLetter = htmltemplate.Must(htmltemplate.New("html").Parse(htmlSource))
	textLetter = texttemplate.Must(texttemplate.New("text").Parse(textSource))
)

// Settings say which server takes the letters and in whose name.
type Settings struct {
	// ServerURL is like smtps://user:password@smtp.example.org:465.
	ServerURL string
	From      string
	// Origin of the site, for the links.
	Origin string
}

type Post struct {
	Origin string
	from   netmail.Address
	server *url.URL
}

func NewPost(settings Settings) (*Post, error) {
	server, err := url.Parse(settings.ServerURL)
	if err != nil || server.Port() == "" || (server.Scheme != schemePlain && server.Scheme != schemeSecure) {
		return nil, errors.New("the mail server must be like smtps://user:password@host:465") // without the address: it holds a password
	}
	from, err := netmail.ParseAddress(settings.From)
	if err != nil {
		return nil, fmt.Errorf("the sender of the letters: %w", err)
	}
	if settings.Origin == "" {
		return nil, errors.New("letters need the address of the site for their links")
	}
	return &Post{Origin: strings.TrimSuffix(settings.Origin, "/"), from: *from, server: server}, nil
}

type content struct {
	Subject, Text, Code, Action, Link, Foot, OffText, OffLink string
}

func (content) SiteName() string { return siteName }

func (post Post) SendCode(ctx context.Context, address, code string) error {
	message, err := post.write(address, "", contentOfCode(code))
	if err != nil {
		return err
	}
	return post.deliver(ctx, address, message)
}

func (post Post) Send(ctx context.Context, letter application.Letter) error {
	written, isKnown := post.contentOf(letter)
	if !isKnown {
		return fmt.Errorf("%w: there are no words for %q", application.ErrMailRefused, letter.Kind)
	}
	message, err := post.write(letter.Address, letter.NoticeID, written)
	if err != nil {
		return err
	}
	return post.deliver(ctx, letter.Address, message)
}

// write returns the letter as it travels: once as plain text and once as a page.
func (post Post) write(address, identifier string, written content) ([]byte, error) {
	var body bytes.Buffer
	parts := multipart.NewWriter(&body)
	for _, part := range []struct {
		kind   string
		render func(target io.Writer, data any) error
	}{{"text/plain", textLetter.Execute}, {"text/html", htmlLetter.Execute}} {
		target, err := parts.CreatePart(textproto.MIMEHeader{"Content-Type": {part.kind + "; charset=utf-8"}, "Content-Transfer-Encoding": {"quoted-printable"}})
		if err != nil {
			return nil, err
		}
		encoder := quotedprintable.NewWriter(target)
		if err := errors.Join(part.render(encoder, written), encoder.Close()); err != nil {
			return nil, err
		}
	}
	if err := parts.Close(); err != nil {
		return nil, err
	}
	headers := [][2]string{
		{"From", post.from.String()},
		{"To", (&netmail.Address{Address: address}).String()},
		{"Subject", mime.QEncoding.Encode("utf-8", written.Subject)},
		{"Date", time.Now().Format(time.RFC1123Z)},
		{"MIME-Version", "1.0"},
		{"Content-Type", "multipart/alternative; boundary=" + parts.Boundary()},
		// Nobody's holiday message has to answer this.
		{"Auto-Submitted", "auto-generated"},
	}
	if identifier != "" {
		// The same for every attempt, so a letter that arrives twice is shown once.
		_, domain, _ := strings.Cut(post.from.Address, "@")
		headers = append(headers, [2]string{"Message-ID", "<" + identifier + "@" + domain + ">"})
	}
	if written.OffLink != "" {
		headers = append(headers, [2]string{"List-Unsubscribe", "<" + written.OffLink + ">"})
	}
	var message bytes.Buffer
	for _, header := range headers {
		fmt.Fprintf(&message, "%s: %s\r\n", header[0], header[1])
	}
	message.WriteString("\r\n")
	message.Write(body.Bytes())
	return message.Bytes(), nil
}

func (post Post) deliver(ctx context.Context, address string, message []byte) error {
	ctx, cancel := context.WithTimeout(ctx, sendLimit)
	defer cancel()
	client, err := post.connect(ctx)
	if err != nil {
		return err
	}
	defer func() { _ = client.Close() }()
	if err := client.Mail(post.from.Address); err != nil {
		return err // about the sender, so it concerns every letter
	}
	if err := client.Rcpt(address); err != nil {
		return refusalOf(err)
	}
	target, err := client.Data()
	if err != nil {
		return err
	}
	if _, err := target.Write(message); err != nil {
		return err
	}
	if err := target.Close(); err != nil {
		return refusalOf(err)
	}
	_ = client.Quit() // the letter was taken already
	return nil
}

func (post Post) connect(ctx context.Context) (*smtp.Client, error) {
	host := post.server.Hostname()
	security := &tls.Config{ServerName: host, MinVersion: tls.VersionTLS12}
	var connection net.Conn
	var err error
	if post.server.Scheme == schemeSecure {
		connection, err = (&tls.Dialer{Config: security}).DialContext(ctx, "tcp", post.server.Host)
	} else {
		connection, err = (&net.Dialer{}).DialContext(ctx, "tcp", post.server.Host)
	}
	if err != nil {
		return nil, err
	}
	deadline, _ := ctx.Deadline()
	client, err := newClient(connection, host, deadline)
	if err != nil {
		return nil, errors.Join(err, connection.Close())
	}
	if isOffered, _ := client.Extension("STARTTLS"); isOffered && post.server.Scheme == schemePlain {
		err = client.StartTLS(security)
	}
	if user := post.server.User; err == nil && user != nil {
		password, _ := user.Password()
		// Refuses to say the password over a connection that is not encrypted.
		err = client.Auth(smtp.PlainAuth("", user.Username(), password, host))
	}
	if err != nil {
		return nil, errors.Join(err, client.Close())
	}
	return client, nil
}

func newClient(connection net.Conn, host string, deadline time.Time) (*smtp.Client, error) {
	if err := connection.SetDeadline(deadline); err != nil {
		return nil, err
	}
	return smtp.NewClient(connection, host)
}

// refusalOf tells a mailbox that does not exist from a server that is busy. The
// answer of the server is left out, because it repeats the address.
func refusalOf(err error) error {
	var answer *textproto.Error
	if !errors.As(err, &answer) {
		return err
	}
	if answer.Code >= firstFinalCode {
		return fmt.Errorf("%w: code %d", application.ErrMailRefused, answer.Code)
	}
	return fmt.Errorf("the mail server asks to try again: code %d", answer.Code)
}
