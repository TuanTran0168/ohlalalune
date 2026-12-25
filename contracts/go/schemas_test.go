package contracts

import (
	"bytes"
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"

	"github.com/santhosh-tekuri/jsonschema/v6"
)

const schemaRoot = "../schemas"
const fixtureRoot = "../fixtures"

func compileSchemas(t *testing.T) func(path string) *jsonschema.Schema {
	t.Helper()
	compiler := jsonschema.NewCompiler()
	err := filepath.WalkDir(schemaRoot, func(path string, entry fs.DirEntry, err error) error {
		if err != nil || entry.IsDir() {
			return err
		}
		document, err := jsonschema.UnmarshalJSON(bytes.NewReader(readFile(t, path)))
		if err != nil {
			return err
		}
		return compiler.AddResource(document.(map[string]any)["$id"].(string), document)
	})
	if err != nil {
		t.Fatal(err)
	}
	return func(path string) *jsonschema.Schema {
		schema, err := compiler.Compile("https://ohlalalune.local/contracts/" + path + ".schema.json")
		if err != nil {
			t.Fatalf("compile %s: %v", path, err)
		}
		return schema
	}
}

func readFile(t *testing.T, path string) []byte {
	t.Helper()
	body, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return body
}

func decodeAny(t *testing.T, body []byte) any {
	t.Helper()
	value, err := jsonschema.UnmarshalJSON(bytes.NewReader(body))
	if err != nil {
		t.Fatal(err)
	}
	return value
}

func assertRoundTrip[Value any](t *testing.T, body []byte) {
	t.Helper()
	var typed Value
	decoder := json.NewDecoder(bytes.NewReader(body))
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(&typed); err != nil {
		t.Fatalf("decode: %v", err)
	}
	written, err := json.Marshal(typed)
	if err != nil {
		t.Fatal(err)
	}
	var before, after any
	_ = json.Unmarshal(body, &before)
	_ = json.Unmarshal(written, &after)
	if !reflect.DeepEqual(before, after) {
		t.Fatalf("round trip changed the document\nbefore: %s\nafter:  %s", body, written)
	}
}

func TestKafkaFixturesMatchSchemasAndTypes(t *testing.T) {
	schemas := compileSchemas(t)
	roundTrips := map[string]func(*testing.T, []byte){
		"kafka/show-timeline.v1":       assertRoundTrip[Message[Timeline]],
		"kafka/table-state.v1":         assertRoundTrip[Message[TableState]],
		"kafka/moderation-state.v1":    assertRoundTrip[Message[ModerationState]],
		"kafka/chat-message.v1":        assertRoundTrip[Message[ChatPosted]],
		"kafka/attendance-recorded.v1": assertRoundTrip[Message[AttendanceRecorded]],
		"kafka/room-moment.v1":         assertRoundTrip[Message[RoomMoment]],
		"kafka/wallet-command.v1":      assertRoundTrip[Message[WalletCommand]],
		"kafka/wallet-event.v1":        assertRoundTrip[Message[WalletEvent]],
		"kafka/payment-command.v1":     assertRoundTrip[Message[PaymentCommand]],
		"kafka/payment-event.v1":       assertRoundTrip[Message[PaymentEvent]],
		"kafka/media-command.v1":       assertRoundTrip[Message[MediaCommand]],
		"kafka/media-event.v1":         assertRoundTrip[Message[MediaEvent]],
	}
	entries, err := os.ReadDir(filepath.Join(schemaRoot, "kafka"))
	if err != nil {
		t.Fatal(err)
	}
	if len(entries) != len(roundTrips) {
		t.Fatalf("%d Kafka schemas but %d Go types: every message needs both", len(entries), len(roundTrips))
	}
	for name, roundTrip := range roundTrips {
		t.Run(name, func(t *testing.T) {
			body := readFile(t, filepath.Join(fixtureRoot, name+".json"))
			if err := schemas(name).Validate(decodeAny(t, body)); err != nil {
				t.Fatal(err)
			}
			roundTrip(t, body)
		})
	}
}

// A quiet moment names the song and no gesture; both are optional.
func TestAQuietMomentMatchesSchemaAndType(t *testing.T) {
	body := readFile(t, filepath.Join(fixtureRoot, "kafka/room-moment-quiet.v1.json"))
	if err := compileSchemas(t)("kafka/room-moment.v1").Validate(decodeAny(t, body)); err != nil {
		t.Fatal(err)
	}
	assertRoundTrip[Message[RoomMoment]](t, body)
}

// The mark of a simulated guest is optional everywhere, and always kept.
func TestCompanionsAreMarkedInSchemasAndTypes(t *testing.T) {
	schemas := compileSchemas(t)
	for fixture, schema := range map[string]string{
		"token/admission-claims-companion.v1":    "token/admission-claims.v1",
		"kafka/chat-message-companion.v1":        "kafka/chat-message.v1",
		"pulse/pulse-contribution-companions.v1": "pulse/pulse-contribution.v1",
	} {
		if err := schemas(schema).Validate(decodeAny(t, readFile(t, filepath.Join(fixtureRoot, fixture+".json")))); err != nil {
			t.Errorf("%s: %v", fixture, err)
		}
	}
	for _, message := range decodeAny(t, readFile(t, filepath.Join(fixtureRoot, "websocket/server-messages-companions.v1.json"))).([]any) {
		if err := schemas("websocket/server-message.v1").Validate(message); err != nil {
			t.Error(err)
		}
	}
	assertRoundTrip[AdmissionClaims](t, readFile(t, filepath.Join(fixtureRoot, "token/admission-claims-companion.v1.json")))
	assertRoundTrip[Message[ChatPosted]](t, readFile(t, filepath.Join(fixtureRoot, "kafka/chat-message-companion.v1.json")))
}

func TestWebSocketAndPulseFixturesMatchSchemas(t *testing.T) {
	schemas := compileSchemas(t)
	for fixture, schema := range map[string]string{
		"websocket/client-messages.v1": "websocket/client-message.v1",
		"websocket/server-messages.v1": "websocket/server-message.v1",
	} {
		compiled := schemas(schema)
		for index, message := range decodeAny(t, readFile(t, filepath.Join(fixtureRoot, fixture+".json"))).([]any) {
			if err := compiled.Validate(message); err != nil {
				t.Errorf("%s[%d]: %v", fixture, index, err)
			}
		}
	}
	pulse := decodeAny(t, readFile(t, filepath.Join(fixtureRoot, "pulse/pulse-contribution.v1.json")))
	if err := schemas("pulse/pulse-contribution.v1").Validate(pulse); err != nil {
		t.Error(err)
	}
}

func TestTokenAndRedisFixturesMatchSchemasAndTypes(t *testing.T) {
	schemas := compileSchemas(t)
	for name, roundTrip := range map[string]func(*testing.T, []byte){
		"token/admission-claims.v1": assertRoundTrip[AdmissionClaims],
		"redis/archived-chat.v1":    assertRoundTrip[ArchivedChat],
		"redis/instance-status.v1":  assertRoundTrip[InstanceStatus],
		"media/voice-track.v1":      assertRoundTrip[VoiceTrack],
	} {
		body := readFile(t, filepath.Join(fixtureRoot, name+".json"))
		if err := schemas(name).Validate(decodeAny(t, body)); err != nil {
			t.Errorf("%s: %v", name, err)
		}
		roundTrip(t, body)
	}
}

func TestRedisKeysMatchTheOtherLanguages(t *testing.T) {
	var keys map[string]string
	if err := json.Unmarshal(readFile(t, filepath.Join(fixtureRoot, "redis/keys.json")), &keys); err != nil {
		t.Fatal(err)
	}
	for name, got := range map[string]string{
		"pulseChannel": PulseChannel(keys["showId"]),
		"presence":     PresenceKey(keys["showId"], keys["areaId"]),
		"areaCount":    AreaCountKey(keys["showId"]),
		"archivedChat": ArchivedChatKey(keys["chatMessageId"]),
		"instances":    InstancesKey,
	} {
		if got != keys[name] {
			t.Errorf("%s is %q, expected %q", name, got, keys[name])
		}
	}
}

func TestTimelineCasesMatchSchemas(t *testing.T) {
	schemas := compileSchemas(t)
	paths, err := filepath.Glob(filepath.Join(fixtureRoot, "timeline", "*.json"))
	if err != nil || len(paths) == 0 {
		t.Fatalf("no timeline cases found: %v", err)
	}
	for _, path := range paths {
		document := decodeAny(t, readFile(t, path)).(map[string]any)
		if err := schemas("common/timeline").Validate(document["timeline"]); err != nil {
			t.Errorf("%s: %v", path, err)
		}
		for _, item := range document["cases"].([]any) {
			testCase := item.(map[string]any)
			if err := schemas("common/stage-cue").Validate(testCase["expected"]); err != nil {
				t.Errorf("%s, %s: %v", path, testCase["name"], err)
			}
		}
	}
}

// A schema that accepts everything would make every test above meaningless.
func TestSchemasRejectBrokenMessages(t *testing.T) {
	schemas := compileSchemas(t)
	fixture := string(readFile(t, filepath.Join(fixtureRoot, "kafka/show-timeline.v1.json")))
	for name, broken := range map[string]string{
		"unknown segment kind":  strings.Replace(fixture, `"kind": "walk_on"`, `"kind": "moonwalk"`, 1),
		"renamed field":         strings.Replace(fixture, `"revision"`, `"version"`, 1),
		"wrong type":            strings.Replace(fixture, `"revision": 7`, `"revision": "7"`, 1),
		"unknown scenery":       strings.Replace(fixture, `"moonlit_wharf"`, `"moon_base"`, 1),
		"too fast light pulse":  strings.Replace(fixture, `"pulseMilliseconds": 833`, `"pulseMilliseconds": 50`, 1),
		"future schema version": strings.Replace(fixture, `"schemaVersion": 1`, `"schemaVersion": 2`, 1),
	} {
		t.Run(name, func(t *testing.T) {
			if broken == fixture {
				t.Fatal("the mutation did not change the fixture")
			}
			if schemas("kafka/show-timeline.v1").Validate(decodeAny(t, []byte(broken))) == nil {
				t.Fatal("the schema accepted a broken message")
			}
		})
	}
}

func TestDecodeMessageIsTolerantButNotBlind(t *testing.T) {
	withNewField := `{"messageId":"m","schemaVersion":1,"occurredAtMilliseconds":1,"addedLater":true,"data":{"guestId":"g","revision":1}}`
	if _, err := DecodeMessage[ModerationState]([]byte(withNewField)); err != nil {
		t.Fatalf("a new optional field must not break an old reader: %v", err)
	}
	for _, body := range []string{`{`, `{"messageId":"m","schemaVersion":2,"data":{}}`, `{"schemaVersion":1,"data":{}}`} {
		if _, err := DecodeMessage[ModerationState]([]byte(body)); err == nil {
			t.Errorf("expected %s to be refused", body)
		}
	}
}
