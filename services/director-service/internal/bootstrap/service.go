package bootstrap

import (
	"context"
	"fmt"
	"log/slog"
	"net/http"
	"os"
	"time"

	"github.com/prometheus/client_golang/prometheus"
	"github.com/prometheus/client_golang/prometheus/collectors"
	"github.com/prometheus/client_golang/prometheus/promhttp"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/backstage"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/cache"
	chores "github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/housekeeping"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/httpapi"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/kafka"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/livekit"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/mail"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/musicproviders"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/postgres"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/programmefile"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/push"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/recordingfiles"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/redis"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/roomvisit"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/security"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/system"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/adapters/words"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/shared/go/broker"
	"github.com/TuanTran0168/ohlalalune/shared/go/database"
	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping"
	"github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/files"
	records "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/kafka"
	rows "github.com/TuanTran0168/ohlalalune/shared/go/housekeeping/postgres"
	"github.com/TuanTran0168/ohlalalune/shared/go/lifecycle"
	"github.com/TuanTran0168/ohlalalune/shared/go/objectstore"
	"github.com/TuanTran0168/ohlalalune/shared/go/operations"
	"github.com/TuanTran0168/ohlalalune/shared/go/outbox"
)

const (
	applicationName     = "director-service"
	shutdownTimeout     = 15 * time.Second
	voiceClientTimeout  = 5 * time.Second
	readConcurrency     = 256
	writeConcurrency    = 64
	entranceConcurrency = 128
	staffConcurrency    = 8
	mailConcurrency     = 8
	linkConcurrency     = 16
)

func RunService(ctx context.Context, configuration Configuration, logger *slog.Logger) error {
	clock, identifiers := system.Clock{}, system.Identifiers{}

	pool, err := database.Connect(ctx, configuration.DatabaseURL, applicationName, configuration.DatabaseConnections)
	if err != nil {
		return err
	}
	defer pool.Close()
	producer, err := kafka.NewClient(configuration.KafkaBrokers)
	if err != nil {
		return err
	}
	defer producer.Close()
	redisClient, err := redis.Connect(configuration.RedisURL)
	if err != nil {
		return err
	}
	defer redisClient.Close()
	privateKey, err := os.ReadFile(configuration.AdmissionPrivateKeyFile)
	if err != nil {
		return fmt.Errorf("admission key: %w", err)
	}
	signer, err := security.NewAdmissionSigner(configuration.AdmissionKeyID, string(privateKey))
	if err != nil {
		return err
	}

	bell := outbox.NewBell()
	work := postgres.NewUnitOfWork(pool, identifiers, clock, bell)
	history := postgres.History{Pool: pool, KeepsDiaries: configuration.KeepsDiaries}
	shows := cache.NewShows(work.Direct().Shows)
	sales := cache.NewSales(work.Sales())
	door := application.Door{Work: work, Sales: sales, Clock: clock}
	limiter := redis.NewRateLimiter(redisClient)
	areas := redis.Areas{Client: redisClient, Clock: clock}
	tables := application.Tables{Work: work, Shows: shows, Areas: areas, Door: door, Identifiers: identifiers, Limiter: limiter, Clock: clock}
	totals := backstage.NewReader(pool, redisClient, clock, configuration.InstanceID)
	attendance, err := kafka.NewAttendanceConsumer(configuration.KafkaBrokers, kafka.AttendanceGroup, history, logger)
	if err != nil {
		return err
	}
	moments, err := kafka.NewMomentConsumer(configuration.KafkaBrokers, kafka.MomentGroup, work.Direct().Moments, logger)
	if err != nil {
		return err
	}
	messages, err := kafka.NewMessageConsumer(configuration.KafkaBrokers, kafka.MessageGroup, postgres.Messages{Pool: pool, KeepsText: configuration.KeepsChat}, logger)
	if err != nil {
		return err
	}
	office := application.BoxOffice{Work: work, Shows: shows, Sales: sales, Limiter: limiter, Clock: clock}
	walletAnswers, err := kafka.NewWalletConsumer(configuration.KafkaBrokers, kafka.WalletGroup, office, logger)
	if err != nil {
		return err
	}

	recordings := application.Recordings{
		Work: work, Identifiers: identifiers, Clock: clock, LimitBytes: configuration.RecordingLimitBytes,
		Files: recordingfiles.Files{
			Originals: objectstore.New(configuration.ObjectStore, configuration.OriginalsBucket),
			Published: objectstore.New(configuration.ObjectStore, configuration.PublishedBucket),
		},
	}
	mediaAnswers, err := kafka.NewMediaConsumer(configuration.KafkaBrokers, kafka.MediaGroup, recordings, logger)
	if err != nil {
		return err
	}

	mailboxes := application.Mailboxes{Work: work, Identifiers: identifiers, Limiter: limiter, Clock: clock}
	if configuration.Mail.ServerURL != "" {
		if mailboxes.Mailer, err = mail.NewPost(configuration.Mail); err != nil {
			return err
		}
	}

	devices := application.Devices{Work: work, Limiter: limiter, Clock: clock}
	if configuration.Push.PrivateKey != "" {
		if devices.Pusher, err = push.NewSender(configuration.Push); err != nil {
			return err
		}
	}

	chatHistory := application.ChatHistory{Work: work, Shows: shows, Areas: areas, Door: door, Limiter: limiter}
	archives := application.ChatArchives{redis.ChatArchive{Client: redisClient}}
	if configuration.KeepsChat {
		kept := postgres.ChatHistory{Pool: pool}
		chatHistory.Reader = kept
		archives = append(archives, kept)
	} else {
		logger.Info("messages are not kept: CHAT_HISTORY is off")
	}

	if !configuration.KeepsDiaries {
		logger.Info("diaries are not kept: LISTENING_DIARY is off")
	}

	links, err := musicproviders.New(configuration.MusicProviders)
	if err != nil {
		return err
	}
	guestSongs := application.GuestSongs{
		Work: work, Rooms: cache.NewRooms(work.Direct().Rooms.Find), Door: door, Links: links, Identifiers: identifiers, Limiter: limiter, Clock: clock,
	}

	registry := prometheus.NewRegistry()
	registry.MustRegister(collectors.NewGoCollector(), collectors.NewProcessCollector(collectors.ProcessCollectorOpts{}), totals)

	useCases := httpapi.UseCases{
		Shows:         application.ShowQueries{Work: work, Shows: shows, Sales: sales, Door: door, Clock: clock},
		Sessions:      application.GuestSessions{Work: work, Identifiers: identifiers, Clock: clock, Limiter: limiter, InvitationCode: configuration.InvitationCode},
		Admissions:    application.AdmitGuest{Work: work, Shows: shows, Areas: areas, Door: door, Signer: signer, Eligibility: configuration.Eligibility, Limiter: limiter, Clock: clock},
		Tables:        tables,
		Requests:      application.SongRequests{Work: work, Shows: shows, Door: door, Limiter: limiter, Clock: clock},
		GuestSongs:    guestSongs,
		MusicLinks:    application.MusicLinks{Links: links, Limiter: limiter},
		Moderation:    application.Moderation{Work: work, Archive: archives, Limiter: limiter, Clock: clock},
		ChatHistory:   chatHistory,
		BoxOffice:     office,
		Points:        application.Points{Work: work, Limiter: limiter, Clock: clock},
		StaffSessions: application.StaffSessions{Work: work, Identifiers: identifiers, Passwords: security.NewPasswords(), Limiter: limiter, Clock: clock},
		House: application.House{
			Work: work, Reader: postgres.House{Pool: pool},
			Library:  application.Libraries{application.ComposedLibrary{Work: work, Logger: logger}, programmefile.Library{Directory: configuration.ProgrammeDirectory}},
			Importer: application.ImportProgramme{Work: work, Identifiers: identifiers},
			Changes:  application.ChangeShow{Work: work, Clock: clock}, Identifiers: identifiers, Clock: clock,
		},
		Recordings:  recordings,
		Composer:    application.Composer{Work: work, Identifiers: identifiers, Clock: clock},
		Rooms:       application.Rooms{Work: work, Importer: application.ImportProgramme{Work: work, Identifiers: identifiers}, Identifiers: identifiers, Clock: clock, OffersCompany: len(configuration.CompanyRoomURLs) > 0},
		Memories:    application.Memories{Shows: shows, Moments: work.Direct().Moments, Attendance: history},
		Notices:     application.Notices{Work: work, Limiter: limiter, Clock: clock},
		Favourites:  application.Favourites{Work: work, Shows: shows, Limiter: limiter, Clock: clock},
		Diary:       application.ListeningDiary{Work: work, Shows: shows, Limiter: limiter, Clock: clock, IsOffered: configuration.KeepsDiaries},
		SongSearch:  application.SongSearch{Index: work.Direct().Songs, Shows: shows, Clock: clock},
		Seasons:     application.Seasons{Switches: cache.NewSeasons(work.Direct().Seasons), Clock: clock},
		Themes:      application.Themes{Reader: cache.NewThemes(work.Direct().Themes), Clock: clock},
		Statistics:  application.Statistics{Reader: postgres.Statistics{Pool: pool}, Shows: shows, Clock: clock},
		Mailboxes:   mailboxes,
		Devices:     devices,
		TicketStubs: history, Backstage: totals, Eligibility: configuration.Eligibility, Clock: clock,
	}

	tasks := []lifecycle.Task{
		{Name: "conductor", Run: application.Conductor{Work: work, Leases: postgres.Leases{Pool: pool}, Clock: clock, Logger: logger, HolderID: configuration.InstanceID}.Run},
		{Name: "outbox", Run: outbox.Delivery{Pool: pool, Publisher: broker.Publisher{Client: producer}, Logger: logger, Bell: bell}.Run},
		{Name: "attendance", Run: attendance.Run},
		{Name: "moments", Run: moments.Run},
		{Name: "messages", Run: messages.Run},
		{Name: "wallet answers", Run: walletAnswers.Run},
		{Name: "media answers", Run: mediaAnswers.Run},
		{Name: "archivist", Run: application.Archivist{Recordings: recordings, Logger: logger}.Run},
		{Name: "ticket sweeper", Run: application.Sweeper{Office: office, Logger: logger}.Run},
		{Name: "herald", Run: application.Herald{Work: work, Clock: clock, Logger: logger}.Run},
		{Name: "housekeeping", Run: housekeeping.Worker{Path: configuration.HousekeepingFile, Logger: logger, Kinds: housekeeping.Join(
			rows.Kinds(pool), records.Kinds(producer), files.Kinds(),
			chores.Kinds(application.Maintenance{Work: work, Tables: tables}, guestSongs),
		)}.Run},
	}
	if mailboxes.IsOffered() {
		postman := application.Postman{Letters: postgres.Letters{Pool: pool}, Mailer: mailboxes.Mailer, Clock: clock, Logger: logger}
		tasks = append(tasks, lifecycle.Task{Name: "postman", Run: postman.Run})
	} else {
		logger.Info("letters are off: SMTP_URL is not set")
	}
	if devices.Pusher != nil {
		courier := application.Courier{Pushes: postgres.Pushes{Pool: pool}, Pusher: devices.Pusher, Clock: clock, Logger: logger}
		tasks = append(tasks, lifecycle.Task{Name: "courier", Run: courier.Run})
	} else {
		logger.Info("pushes are off: PUSH_PRIVATE_KEY is not set")
	}
	if len(configuration.CompanyRoomURLs) > 0 {
		host := application.Host{
			Work: work, Shows: shows, Leases: postgres.Leases{Pool: pool}, Areas: areas, Signer: signer, Eligibility: configuration.Eligibility,
			Door: roomvisit.Door{Addresses: configuration.CompanyRoomURLs}, Script: words.Company{}, Identifiers: identifiers, Clock: clock, Logger: logger, HolderID: configuration.InstanceID,
		}
		tasks = append(tasks, lifecycle.Task{Name: "host of simulated guests", Run: host.Run})
	} else {
		logger.Info("simulated guests are off: COMPANY_ROOM_URLS is not set")
	}
	if configuration.VoiceAPIURL != "" {
		voice := application.Voice{
			Work: work, Door: door, Eligibility: configuration.Eligibility, Limiter: limiter, Clock: clock, Logger: logger,
			Server: livekit.Server{
				PublicURL: configuration.VoicePublicURL, APIURL: configuration.VoiceAPIURL, APIKey: configuration.VoiceAPIKey, APISecret: configuration.VoiceAPISecret,
				Client: &http.Client{Timeout: voiceClientTimeout},
			},
		}
		useCases.Voice = &voice
		tasks = append(tasks, lifecycle.Task{Name: "voice", Run: voice.Run})
	}

	api := httpapi.NewHandler(useCases, httpapi.Settings{
		IsSecure: configuration.IsSecure, TrustsProxyHeaders: configuration.TrustsProxyHeaders,
		ReadConcurrency: readConcurrency, WriteConcurrency: writeConcurrency, EntranceConcurrency: entranceConcurrency, StaffConcurrency: staffConcurrency, MailConcurrency: mailConcurrency, LinkConcurrency: linkConcurrency,
	}, logger, httpapi.NewMetrics(registry))
	operationsHandler := operations.Handler(promhttp.HandlerFor(registry, promhttp.HandlerOpts{ErrorHandling: promhttp.ContinueOnError}),
		map[string]operations.Check{"database": pool.Ping})
	tasks = append(tasks,
		lifecycle.Task{Name: "http", Run: operations.Serve(httpapi.NewServer(configuration.HTTPAddress, api))},
		lifecycle.Task{Name: "operations", Run: operations.Serve(operations.NewServer(configuration.OperationsAddress, operationsHandler))},
	)
	logger.Info("the director is ready", "address", configuration.HTTPAddress)
	return lifecycle.Run(ctx, logger, shutdownTimeout, tasks...)
}

// Prepare brings the database and the topics up to date before a new version
// starts. It may run several times and on several instances.
func Prepare(ctx context.Context, configuration Configuration) error {
	pool, err := database.Connect(ctx, configuration.DatabaseURL, applicationName, 2)
	if err != nil {
		return err
	}
	defer pool.Close()
	if err := postgres.Migrate(ctx, pool); err != nil {
		return fmt.Errorf("migrations: %w", err)
	}
	client, err := kafka.NewClient(configuration.KafkaBrokers)
	if err != nil {
		return err
	}
	defer client.Close()
	return kafka.EnsureTopics(ctx, client, configuration.KafkaReplication)
}
