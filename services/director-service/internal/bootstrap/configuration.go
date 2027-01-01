// Package bootstrap reads the configuration, builds the adapters and hands them
// to the use cases. It is the only package that knows all the others.
package bootstrap

import (
	"fmt"
	"os"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/mail"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/push"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
	"github.com/TuanTran0168/ohlalalune/shared/go/configuration"
	"github.com/TuanTran0168/ohlalalune/shared/go/objectstore"
)

type Configuration struct {
	InstanceID              string
	LogLevel                string
	HTTPAddress             string
	OperationsAddress       string
	DatabaseURL             string
	DatabaseConnections     int
	KafkaBrokers            []string
	KafkaReplication        int
	RedisURL                string
	AdmissionKeyID          string
	AdmissionPrivateKeyFile string
	Eligibility             guest.ChatEligibility
	InvitationCode          string
	KeepsChat               bool
	KeepsDiaries            bool
	IsSecure                bool
	TrustsProxyHeaders      bool
	VoicePublicURL          string
	VoiceAPIURL             string
	VoiceAPIKey             string
	VoiceAPISecret          string
	ProgrammeDirectory      string
	ObjectStore             objectstore.Settings
	OriginalsBucket         string
	PublishedBucket         string
	RecordingLimitBytes     int64
	Mail                    mail.Settings
	Push                    push.Settings
	// CompanyRoomURLs are the realtime instances that simulated guests visit.
	CompanyRoomURLs []string
	// HousekeepingFile says what is forgotten and when.
	HousekeepingFile string
	// MusicProviders are places that guests may paste links from. Empty means all.
	MusicProviders []string
}

const (
	defaultDatabaseConnections = 20
	// defaultRecordingBytes leaves room below the 10 GB that object stores give away.
	defaultRecordingBytes  = 8_000_000_000
	yes                    = "true"
	shortestInvitationCode = 12
)

var eligibilities = map[string]guest.ChatEligibility{
	"disabled": guest.NobodyTalks{}, "invited_only": guest.InvitedTalk{}, "everyone": guest.EveryoneTalk{},
}

// ReadStorageConfiguration reads what the command-line tools need.
func ReadStorageConfiguration() (Configuration, error) {
	reader := configuration.NewReader(os.Getenv)
	loaded := readStorage(reader)
	return loaded, reader.Err()
}

func readStorage(reader *configuration.Reader) Configuration {
	hostname, _ := os.Hostname()
	return Configuration{
		InstanceID:          reader.Text("INSTANCE_ID", hostname),
		LogLevel:            reader.Text("LOG_LEVEL", "info"),
		DatabaseURL:         reader.Required("DATABASE_URL"),
		DatabaseConnections: reader.Integer("DATABASE_CONNECTIONS", defaultDatabaseConnections),
		KafkaBrokers:        reader.List("KAFKA_BROKERS"),
		KafkaReplication:    reader.Integer("KAFKA_REPLICATION_FACTOR", 1),
	}
}

func ReadConfiguration() (Configuration, error) {
	reader := configuration.NewReader(os.Getenv)
	loaded := readStorage(reader)
	loaded.HTTPAddress = reader.Text("HTTP_ADDRESS", ":8080")
	loaded.OperationsAddress = reader.Text("OPERATIONS_ADDRESS", ":9090")
	loaded.ProgrammeDirectory = reader.Text("PROGRAMME_DIRECTORY", "/programmes")
	loaded.ObjectStore = objectstore.ReadSettings(reader)
	loaded.OriginalsBucket = reader.Required("ORIGINALS_BUCKET")
	loaded.PublishedBucket = reader.Required("PUBLISHED_BUCKET")
	loaded.RecordingLimitBytes = int64(reader.Integer("RECORDING_LIMIT_BYTES", defaultRecordingBytes))
	loaded.RedisURL = reader.Required("REDIS_URL")
	loaded.AdmissionKeyID = reader.Required("ADMISSION_KEY_ID")
	loaded.AdmissionPrivateKeyFile = reader.Required("ADMISSION_PRIVATE_KEY_FILE")
	loaded.InvitationCode = reader.Text("CHAT_INVITATION_CODE", "")
	loaded.KeepsChat = reader.Text("CHAT_HISTORY", yes) == yes
	loaded.KeepsDiaries = reader.Text("LISTENING_DIARY", yes) == yes
	loaded.Mail = mail.Settings{
		ServerURL: reader.Text("SMTP_URL", ""), From: reader.Text("MAIL_FROM", ""), Origin: reader.Text("PUBLIC_ORIGIN", ""),
	}
	loaded.Push = push.Settings{
		PrivateKey: reader.Text("PUSH_PRIVATE_KEY", ""), Origin: loaded.Mail.Origin, ExtraServices: reader.List("PUSH_EXTRA_SERVICES"),
	}
	loaded.CompanyRoomURLs = reader.List("COMPANY_ROOM_URLS")
	loaded.MusicProviders = reader.List("MUSIC_PROVIDERS")
	loaded.HousekeepingFile = reader.Text("HOUSEKEEPING_FILE", "/housekeeping.yaml")
	loaded.IsSecure = reader.Text("IS_SECURE", yes) == yes
	loaded.TrustsProxyHeaders = reader.Text("TRUST_PROXY_HEADERS", "") == yes
	loaded.VoicePublicURL = reader.Text("LIVEKIT_PUBLIC_URL", "")
	loaded.VoiceAPIURL = reader.Text("LIVEKIT_API_URL", "")
	loaded.VoiceAPIKey = reader.Text("LIVEKIT_API_KEY", "")
	loaded.VoiceAPISecret = reader.Text("LIVEKIT_API_SECRET", "")
	if len(loaded.KafkaBrokers) == 0 {
		reader.Reject(fmt.Errorf("KAFKA_BROKERS is required"))
	}
	// Talking is off unless an operator decides otherwise.
	name := reader.Text("CHAT_ELIGIBILITY", "disabled")
	eligibility, known := eligibilities[name]
	if !known {
		reader.Reject(fmt.Errorf("CHAT_ELIGIBILITY %q is not one of disabled, invited_only, everyone", name))
	}
	loaded.Eligibility = eligibility
	if name == "invited_only" && len(loaded.InvitationCode) < shortestInvitationCode {
		reader.Reject(fmt.Errorf("CHAT_INVITATION_CODE needs at least %d characters with invited_only", shortestInvitationCode))
	}
	return loaded, reader.Err()
}
