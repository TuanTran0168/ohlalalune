"use client";

import { type FormEvent, useRef } from "react";

import type { GuestSongSwitches } from "@/api/director";
import { type DayPart, house, type MusicRoom, type Permission, type Recording } from "@/api/staff";
import { ConfirmButton } from "@/components/common/ConfirmButton";
import type { SceneryKey } from "@/stage/sceneries/names";
import type { StageLook } from "@/stage/stageLook";
import { formatLength, formatSpan, formatTime } from "@/text/format";
import { houseText } from "@/text/house";

import { ByHour, canFollow } from "./ByHour";
import { type ChosenSong, chosenSong, recallSong, sourceKeyOf, toDraftSong } from "./chosenSong";
import { LONGEST_TITLE } from "./Composer";
import { MusicLinks } from "./MusicLinks";
import { PlacePicture } from "./PlacePicture";
import { SceneryChoice, SongPicker, SongSlip } from "./SongFields";
import { lookIn, StageLookFields } from "./StageLookFields";
import { useChange, useFresh } from "./useHouse";

const words = houseText.rooms;
/** Often enough to follow which song is on. */
const REFRESH_EVERY = 5_000;
const MAXIMUM_SONGS = 50;
const COMPANY_SEATS = [0, 5, 10, 20, 40, 60];

/** A room that is being written. The office keeps it while other tabs are open. */
export interface RoomInHand {
  /** Missing for a room that does not exist yet. */
  changes?: Pick<MusicRoom, "showId" | "revision">;
  title: string;
  sceneryKeys: SceneryKey[];
  look: StageLook;
  songs: ChosenSong[];
  isByHour: boolean;
  dayParts: DayPart[];
}

export const NEW_ROOM: RoomInHand = {
  title: "",
  sceneryKeys: ["jazz_cellar"],
  look: {},
  songs: [],
  isByHour: false,
  dayParts: [],
};

interface RoomsProps {
  room: RoomInHand;
  onRoom(room: RoomInHand): void;
  may(permission: Permission): boolean;
  onSignedOut(): void;
}

export function Rooms({ may, onRoom, onSignedOut, room }: RoomsProps) {
  const rooms = useFresh(house.listRooms, REFRESH_EVERY, onSignedOut);
  const archive = useFresh(house.listRecordings, REFRESH_EVERY, onSignedOut);
  const form = useRef<HTMLFormElement>(null);
  const recordings = archive.answer?.recordings.filter(({ status }) => status === "ready") ?? [];
  const takeInHand = ({ revision, room, showId }: MusicRoom) => {
    if (!room) return; // a room from a file has no such button
    const { dayParts = [], isByHour = false, look = {}, sceneryKeys, songs, title } = room;
    const known = songs.map((song) => recallSong(song, recordings)).filter((song) => song !== null);
    onRoom({ changes: { showId, revision }, title, sceneryKeys, look, songs: known, isByHour, dayParts });
    form.current?.scrollIntoView();
  };
  return (
    <div className="pile">
      <section className="openRooms" aria-labelledby="openRooms">
        <h2 id="openRooms">{words.open}</h2>
        {(rooms.isUnavailable || archive.isUnavailable) && <p role="alert">{houseText.unavailable}</p>}
        {rooms.answer?.rooms.length === 0 && <p className="empty">{words.none}</p>}
        {rooms.answer?.rooms.map((open) => (
          <RoomSlip
            key={open.showId}
            open={open}
            mayClose={may("cancel_shows")}
            // Without the archive the songs would have no names.
            offersCompany={rooms.answer?.offersCompany ?? false}
            onChange={archive.answer ? () => takeInHand(open) : undefined}
            onChanged={rooms.refresh}
            onSignedOut={onSignedOut}
          />
        ))}
      </section>
      <RoomForm
        ref={form}
        room={room}
        recordings={recordings}
        onRoom={onRoom}
        onChanged={rooms.refresh}
        onSignedOut={onSignedOut}
      />
    </div>
  );
}

interface RoomSlipProps {
  open: MusicRoom;
  mayClose: boolean;
  offersCompany: boolean;
  onChange?: () => void;
  onChanged(): Promise<void>;
  onSignedOut(): void;
}

function RoomSlip({ mayClose, offersCompany, onChange, onChanged, onSignedOut, open }: RoomSlipProps) {
  const { change, isBusy, problem } = useChange(onSignedOut);
  const close = () =>
    void change(async () => {
      await house.cancel(open.showId);
      await onChanged();
    });
  const invite = (seats: number) =>
    void change(async () => {
      await house.inviteCompany(open.showId, seats);
      await onChanged();
    });
  return (
    <article className="slip roomSlip" aria-label={open.title}>
      {open.sceneryKey && <PlacePicture sceneryKey={open.sceneryKey} />}
      <h3>{open.title}</h3>
      {open.currentTheme && <p>{open.currentTheme}</p>}
      {open.currentSongTitle && <p className="nowPlaying">{words.playing(open.currentSongTitle)}</p>}
      <p className="quietWords">{words.round(open.songCount, formatSpan(open.roundMilliseconds))}</p>
      {offersCompany && (
        <label className="field company">
          {words.company}
          <select value={open.companySeats} disabled={isBusy} onChange={(event) => invite(Number(event.target.value))}>
            {[...new Set([...COMPANY_SEATS, open.companySeats])]
              .sort((one, other) => one - other)
              .map((seats) => (
                <option key={seats} value={seats}>
                  {words.companySeats(seats)}
                </option>
              ))}
          </select>
          <small>{words.companyHint}</small>
        </label>
      )}
      <GuestSongs
        open={open}
        isBusy={isBusy}
        onSwitch={(switches) =>
          void change(async () => {
            await house.switchGuestSongs(open.showId, switches);
            await onChanged();
          })
        }
        onRemove={(requestId) =>
          void change(async () => {
            await house.removeGuestSong(open.showId, requestId);
            await onChanged();
          })
        }
      />
      {problem && <p role="alert">{problem}</p>}
      <div className="choices">
        <a className="button" href={`/shows/${open.showId}`} target="_blank" rel="noopener">
          {houseText.shows.visit}
        </a>
        {open.room && (
          <button className="button" type="button" disabled={!onChange} onClick={onChange}>
            {words.change}
          </button>
        )}
        {mayClose && (
          <ConfirmButton className="button grave" question={words.confirmClose} onConfirm={close}>
            {words.close}
          </ConfirmButton>
        )}
      </div>
    </article>
  );
}

interface GuestSongsProps {
  open: MusicRoom;
  isBusy: boolean;
  onSwitch(switches: GuestSongSwitches): void;
  onRemove(requestId: string): void;
}

/** What guests may ask for in this room, and what they did. */
function GuestSongs({ isBusy, onRemove, onSwitch, open }: GuestSongsProps) {
  const { queue, takesGuestSongs, takesLinks } = open;
  const about = words.guestSongs;
  return (
    <div className="guestSongs">
      <label className="check">
        <input
          type="checkbox"
          checked={takesGuestSongs}
          disabled={isBusy}
          onChange={(event) => onSwitch({ takesGuestSongs: event.target.checked, takesLinks })}
        />
        {about.takes}
      </label>
      {takesGuestSongs && (
        <label className="check">
          <input
            type="checkbox"
            checked={takesLinks}
            disabled={isBusy}
            onChange={(event) => onSwitch({ takesGuestSongs, takesLinks: event.target.checked })}
          />
          {about.takesLinks}
        </label>
      )}
      {queue.length > 0 && (
        <section aria-label={about.queue}>
          <h4>{about.queue}</h4>
          <ol>
            {queue.map(({ artist, requestId, startsAtMilliseconds, title }) => (
              <li key={requestId}>
                <span>
                  {formatTime(startsAtMilliseconds)} {title} <small>{artist}</small>
                </span>
                <ConfirmButton className="button" question={about.confirmRemove} onConfirm={() => onRemove(requestId)}>
                  {about.removeShort}
                </ConfirmButton>
              </li>
            ))}
          </ol>
        </section>
      )}
    </div>
  );
}

interface RoomFormProps {
  ref: React.Ref<HTMLFormElement>;
  room: RoomInHand;
  recordings: Recording[];
  onRoom(room: RoomInHand): void;
  onChanged(): Promise<void>;
  onSignedOut(): void;
}

function RoomForm({ onChanged, onRoom, onSignedOut, recordings, ref, room }: RoomFormProps) {
  const { changes, dayParts, isByHour, look, sceneryKeys, songs, title } = room;
  const { change, isBusy, problem } = useChange(onSignedOut);
  const edit = (edited: Partial<RoomInHand>) => onRoom({ ...room, ...edited });
  const isChosen = (key: string) => songs.some((song) => key === sourceKeyOf(song));
  const missing = recordings.filter(({ recordingId }) => !isChosen(recordingId));
  const space = MAXIMUM_SONGS - songs.length;
  const addAll = () => {
    const added = missing.slice(0, space).map(({ recordingId }) => chosenSong(recordingId, recordings));
    edit({ songs: [...songs, ...added.filter((song) => song !== null)] });
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    void change(async () => {
      const byHour = { ...(isByHour && { isByHour }), ...(dayParts.length > 0 && { dayParts }) };
      const draft = { title, sceneryKeys, songs: songs.map(toDraftSong), ...byHour, ...lookIn(look) };
      await (changes ? house.changeRoom(changes, draft) : house.openRoom(draft));
      onRoom(NEW_ROOM);
      await onChanged();
    });
  };
  const canOpen = songs.length > 0 && (isByHour ? canFollow(dayParts, songs) : sceneryKeys.length > 0);
  const total = songs.reduce((sum, song) => sum + song.durationMilliseconds, 0);
  return (
    <form className="slip evening" ref={ref} onSubmit={submit}>
      <h2>{changes ? words.changeTitle : words.title}</h2>
      <p className="quietWords">{changes ? words.changeHint : words.hint}</p>
      <label className="field">
        {words.name}
        <input required maxLength={LONGEST_TITLE} value={title} onChange={(event) => edit({ title: event.target.value })} />
      </label>
      <ByHour isByHour={isByHour} dayParts={dayParts} songs={songs} onChange={edit} />
      {!isByHour && (
        <SceneryChoice legend={words.sceneries} chosen={sceneryKeys} onChange={(keys) => edit({ sceneryKeys: keys })} />
      )}

      <StageLookFields
        look={look}
        sceneryKeys={isByHour ? [...new Set(dayParts.map(({ sceneryKey }) => sceneryKey))] : sceneryKeys}
        onChange={(chosen) => edit({ look: chosen })}
      />

      <h3>{words.songs(songs.length, formatLength(total))}</h3>
      <ul className="runningOrder loose">
        {songs.map((song) => (
          <SongSlip
            key={song.key}
            song={song}
            onChange={(changed) => edit({ songs: songs.map((other) => (other === song ? { ...song, ...changed } : other)) })}
            onRemove={() => edit({ songs: songs.filter((other) => other !== song) })}
          />
        ))}
      </ul>
      {space > 0 && (
        <SongPicker
          label={houseText.composer.add}
          action={houseText.composer.addChosen}
          recordings={missing}
          isTaken={isChosen}
          onPick={(song) => edit({ songs: [...songs, song] })}
        />
      )}
      {space > 0 && <MusicLinks space={space} isTaken={isChosen} onAdd={(added) => edit({ songs: [...songs, ...added] })} />}
      {space > 0 && missing.length > 1 && (
        <button className="button" type="button" onClick={addAll}>
          {words.addAll(Math.min(space, missing.length))}
        </button>
      )}
      {problem && <p role="alert">{problem}</p>}
      <div className="choices">
        <button className="button primary" type="submit" disabled={isBusy || !canOpen}>
          {changes ? words.save : words.submit}
        </button>
        {changes && (
          <button className="button" type="button" onClick={() => onRoom(NEW_ROOM)}>
            {words.giveUp}
          </button>
        )}
      </div>
    </form>
  );
}
