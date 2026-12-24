// Package livekit talks to the LiveKit voice server: one audio-only room for
// each table. It uses the documented HTTP API directly, which needs a signed
// token and JSON, instead of the much larger server SDK.
package livekit

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"time"

	"github.com/golang-jwt/jwt/v5"

	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/application"
	"github.com/TuanTran0168/ohlalalune/services/director-service/internal/domain/guest"
)

const (
	roomPrefix         = "table-"
	accessLifetime     = time.Minute // only has to last until the connection is made
	serviceLifetime    = time.Minute
	requestTimeout     = 3 * time.Second
	maximumAnswerBytes = 4 << 20
)

type Server struct {
	PublicURL string // what browsers connect to, for example wss://voice.example
	APIURL    string
	APIKey    string
	APISecret string
	Client    *http.Client
}

type videoGrant struct {
	RoomJoin          bool     `json:"roomJoin,omitempty"`
	RoomList          bool     `json:"roomList,omitempty"`
	RoomAdmin         bool     `json:"roomAdmin,omitempty"`
	Room              string   `json:"room,omitempty"`
	CanSubscribe      *bool    `json:"canSubscribe,omitempty"`
	CanPublish        *bool    `json:"canPublish,omitempty"`
	CanPublishData    *bool    `json:"canPublishData,omitempty"`
	CanPublishSources []string `json:"canPublishSources,omitempty"`
}

type accessClaims struct {
	jwt.RegisteredClaims
	Name  string     `json:"name,omitempty"`
	Video videoGrant `json:"video"`
}

func (server Server) sign(subject, name string, grant videoGrant, now time.Time, lifetime time.Duration) (string, error) {
	return jwt.NewWithClaims(jwt.SigningMethodHS256, accessClaims{
		RegisteredClaims: jwt.RegisteredClaims{Issuer: server.APIKey, Subject: subject, NotBefore: jwt.NewNumericDate(now), ExpiresAt: jwt.NewNumericDate(now.Add(lifetime))},
		Name:             name, Video: grant,
	}).SignedString([]byte(server.APISecret))
}

func (server Server) IssueAccess(tableID string, visitor guest.Guest, now time.Time) (application.VoiceAccess, error) {
	yes, no := true, false
	token, err := server.sign(visitor.ID, visitor.DisplayName, videoGrant{
		RoomJoin: true, Room: roomPrefix + tableID,
		CanSubscribe: &yes, CanPublish: &yes, CanPublishData: &no, CanPublishSources: []string{"microphone"},
	}, now, accessLifetime)
	return application.VoiceAccess{URL: server.PublicURL, Token: token, ExpiresAt: now.Add(accessLifetime)}, err
}

type participant struct {
	Identity string `json:"identity"`
	Tracks   []struct {
		SID string `json:"sid"`
	} `json:"tracks"`
}

func (server Server) ListRooms(ctx context.Context) ([]application.VoiceRoom, error) {
	var answer struct {
		Rooms []struct {
			Name string `json:"name"`
		} `json:"rooms"`
	}
	if err := server.call(ctx, "ListRooms", "", struct{}{}, &answer); err != nil {
		return nil, err
	}
	var rooms []application.VoiceRoom
	for _, room := range answer.Rooms {
		tableID, isTable := strings.CutPrefix(room.Name, roomPrefix)
		if !isTable {
			continue
		}
		participants, err := server.listParticipants(ctx, tableID)
		if err != nil {
			return nil, err
		}
		found := application.VoiceRoom{TableID: tableID}
		for _, present := range participants {
			found.GuestIDs = append(found.GuestIDs, present.Identity)
		}
		rooms = append(rooms, found)
	}
	return rooms, nil
}

func (server Server) listParticipants(ctx context.Context, tableID string) ([]participant, error) {
	var answer struct {
		Participants []participant `json:"participants"`
	}
	err := server.call(ctx, "ListParticipants", tableID, map[string]string{"room": roomPrefix + tableID}, &answer)
	return answer.Participants, err
}

func (server Server) Remove(ctx context.Context, tableID, guestID string) error {
	return server.call(ctx, "RemoveParticipant", tableID, map[string]string{"room": roomPrefix + tableID, "identity": guestID}, nil)
}

func (server Server) Separate(ctx context.Context, tableID string, pair [2]string) error {
	participants, err := server.listParticipants(ctx, tableID)
	if err != nil {
		return err
	}
	for _, speaker := range participants {
		listener := ""
		switch speaker.Identity {
		case pair[0]:
			listener = pair[1]
		case pair[1]:
			listener = pair[0]
		}
		if listener == "" || len(speaker.Tracks) == 0 {
			continue
		}
		tracks := make([]string, len(speaker.Tracks))
		for index, track := range speaker.Tracks {
			tracks[index] = track.SID
		}
		if err := server.call(ctx, "UpdateSubscriptions", tableID,
			map[string]any{"room": roomPrefix + tableID, "identity": listener, "track_sids": tracks, "subscribe": false}, nil); err != nil {
			return err
		}
	}
	return nil
}

func (server Server) call(ctx context.Context, method, tableID string, request, answer any) error {
	ctx, cancel := context.WithTimeout(ctx, requestTimeout)
	defer cancel()
	grant := videoGrant{RoomList: true}
	if tableID != "" {
		grant = videoGrant{RoomAdmin: true, Room: roomPrefix + tableID}
	}
	token, err := server.sign("", "", grant, time.Now(), serviceLifetime)
	if err != nil {
		return err
	}
	body, err := json.Marshal(request)
	if err != nil {
		return err
	}
	call, err := http.NewRequestWithContext(ctx, http.MethodPost, server.APIURL+"/twirp/livekit.RoomService/"+method, bytes.NewReader(body))
	if err != nil {
		return err
	}
	call.Header.Set("Content-Type", "application/json")
	call.Header.Set("Authorization", "Bearer "+token)
	response, err := server.Client.Do(call)
	if err != nil {
		return fmt.Errorf("%w: %w", application.ErrVoiceUnavailable, err)
	}
	defer response.Body.Close()
	content, err := io.ReadAll(io.LimitReader(response.Body, maximumAnswerBytes))
	if err != nil {
		return err
	}
	if response.StatusCode == http.StatusNotFound {
		return nil // the room or the person is already gone
	}
	if response.StatusCode != http.StatusOK {
		return fmt.Errorf("LiveKit %s answered %d: %s", method, response.StatusCode, content)
	}
	if answer == nil {
		return nil
	}
	return json.Unmarshal(content, answer)
}
