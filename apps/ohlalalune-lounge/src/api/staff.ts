import type { Performance } from "@ohlalalune/contracts";

import type { UploadPart } from "@/live/uploadDesk";
import type { SingerKey } from "@/stage/performers/singerKey";
import type { SceneryKey } from "@/stage/sceneries";
import type { StageLook } from "@/stage/stageLook";

import { call } from "./call";
import type { GuestSongSwitches, LinkedTrack, NoticeKind, QueuedSong, Season, ShowMemory, ThemeChange } from "./director";

export type Permission =
  | "view_house"
  | "schedule_shows"
  | "sell_tickets"
  | "cancel_shows"
  | "create_vouchers"
  | "manage_recordings"
  | "switch_notices"
  | "decorate_house";

export interface StaffMember {
  username: string;
  role: "manager" | "usher";
  permissions: Permission[];
}

export interface SaleTerms {
  pricePoints: number;
  capacity: number;
  isOpen: boolean;
}

export interface HouseSale extends SaleTerms {
  /** Places that are taken, paid or not yet. */
  held: number;
  awaiting: number;
  issued: number;
  admitted: number;
  refunding: number;
}

export interface HouseShow {
  showId: string;
  title: string;
  mode: "once" | "loop";
  status: "scheduled" | "finished" | "cancelled";
  isOver: boolean;
  startsAtMilliseconds: number;
  durationMilliseconds: number;
  sceneryKey: SceneryKey;
  canSellTickets: boolean;
  ticketSale?: HouseSale;
}

export interface PlannedEvening {
  programmeKey: string;
  title: string;
  sceneryKeys: SceneryKey[];
  durationMilliseconds: number;
  songTitles: string[];
  canSellTickets: boolean;
  /** Put together by the staff, who may remove it. */
  isComposed?: boolean;
}

export type RecordingFailure = "missing" | "not_media" | "no_sound" | "too_short" | "too_long" | "broken" | "timed_out";

export interface Recording {
  recordingId: string;
  title: string;
  artist: string;
  status: "uploading" | "processing" | "ready" | "failed";
  sizeBytes: number;
  canRetry: boolean;
  isInUse: boolean;
  createdAtMilliseconds: number;
  failureReason?: RecordingFailure;
  kind?: "audio" | "video";
  durationMilliseconds?: number;
  playableUrl?: string;
}

export interface RecordingArchive {
  recordings: Recording[];
  usedBytes: number;
  limitBytes: number;
  /** The largest file that can be uploaded. */
  maximumBytes: number;
}

export interface RecordingDetails {
  title: string;
  artist: string;
  rightsNote: string;
  hasRights: boolean;
  sizeBytes: number;
}

export type ArrangementKey = Extract<Performance["source"], { kind: "synthesized" }>["arrangementKey"];
export type Mood = "warm" | "melancholy" | "dreamy" | "lively";
/** How a video can be shown. A song without one is always sung on stage. */
export type StagingMode = "big_screen" | "singer_beside_screen" | "blended_video";

export type Tempo = "slower" | "faster";
export type GenreKey = NonNullable<Performance["genreKey"]>;

export interface DraftSong {
  recordingId?: string;
  arrangementKey?: ArrangementKey;
  /** On YouTube. Its length is needed too, because only the player knows it. */
  videoId?: string;
  /** Of a track that plays in the player of another place. */
  provider?: string;
  trackId?: string;
  durationMilliseconds?: number;
  title?: string;
  artist?: string;
  singer?: SingerKey;
  genreKey?: GenreKey;
  /** Of a tune of the house band. Missing for the tempo in which it was written. */
  tempo?: Tempo;
  mood: Mood;
  stagingMode?: StagingMode;
  captionAfter?: string;
}

export interface ProgrammeDraft {
  title: string;
  sceneryKeys: SceneryKey[];
  look?: StageLook;
  openingCaption: string;
  closingCaption: string;
  songs: DraftSong[];
  /** Performed only when the room asks for one more song. */
  encore?: DraftSong;
}

export interface RoomDraft {
  title: string;
  sceneryKeys: SceneryKey[];
  look?: StageLook;
  /** Every song once. The Director decides the order. */
  songs: DraftSong[];
  /** Whether the music follows `dayParts`. They are kept while this is off. */
  isByHour?: boolean;
  dayParts?: DayPart[];
}

/** Lasts until the next one begins. */
export interface DayPart {
  /** Of the day in Vietnam, where the house is. */
  startsAtMinute: number;
  theme: string;
  genreKeys: GenreKey[];
  sceneryKey: SceneryKey;
}

/** A room that is open around the clock. */
export interface MusicRoom {
  showId: string;
  title: string;
  /** Where the room is now; it may move after every round. */
  sceneryKey?: SceneryKey;
  songCount: number;
  revision: number;
  roundMilliseconds: number;
  currentSongTitle?: string;
  /** Of a room whose music follows the hour. */
  currentTheme?: string;
  /** Up to how many guests simulated ones fill the room. */
  companySeats: number;
  takesGuestSongs: boolean;
  takesLinks: boolean;
  /** Songs that guests asked for, on stage or still to come. */
  queue: QueuedSong[];
  /** Missing for a room that was opened from a file. */
  room?: RoomDraft;
}

export interface Voucher {
  code: string;
  points: number;
  maximumUses: number;
  used: number;
  expiresAtMilliseconds: number;
}

export type NoticeChannel = "site" | "mail" | "push";

export interface NoticeSwitch {
  kind: NoticeKind;
  channel: NoticeChannel;
  isOn: boolean;
}

export interface NoticeSwitches {
  hasMailServer: boolean;
  /** False where the house has no key for push services. */
  isPushOn: boolean;
  switches: NoticeSwitch[];
}

/** The season that is on, or else the one that comes next. */
export interface SeasonSwitch extends Season {
  isOn: boolean;
}

export interface ThemeSwitch {
  themeKey: string;
  isOn: boolean;
}

/** What the staff choose from, and what is worn now or soon. */
export interface Wardrobe {
  serverTimeMilliseconds: number;
  switches: ThemeSwitch[];
  changes: ThemeChange[];
}

/** The periods the Director compares. */
export const STATISTICS_DAYS = [7, 30, 90] as const;
export type StatisticsDays = (typeof STATISTICS_DAYS)[number];

export interface Gathering {
  /** Of all guests together. */
  listenedMilliseconds: number;
  largestAudience: number;
  /** As if the whole room had clapped all that time. */
  applauseMilliseconds: number;
  flowers: number;
  messages: number;
}

export interface HouseTotals extends Gathering {
  evenings: number;
  guests: number;
  returningGuests: number;
  ticketsSold: number;
  points: number;
}

export interface ShowStatistics extends Gathering {
  showId: string;
  title: string;
  mode: "once" | "loop";
  status: "scheduled" | "finished" | "cancelled";
  startsAtMilliseconds: number;
  sceneryKey: string;
  guests: number;
  ticketsSold: number;
}

export interface HouseStatistics {
  sinceAtMilliseconds: number;
  untilAtMilliseconds: number;
  totals: HouseTotals;
  before: HouseTotals;
  days: (Gathering & { dayAtMilliseconds: number })[];
  /** Weekday 0 is Sunday. */
  hours: { weekday: number; hour: number; averageAudience: number }[];
  songs: (Gathering & { songKey: string; title: string; artist: string; shows: number; likedBy: number })[];
  shows: ShowStatistics[];
}

export interface ShowStatisticsReport {
  sinceAtMilliseconds: number;
  untilAtMilliseconds: number;
  stepMilliseconds: number;
  show: ShowStatistics;
  /** Empty before the show begins. */
  curve: { atMilliseconds: number; audience: number; applause: number; messages: number }[];
  songs: (Gathering & {
    performanceId: string;
    title: string;
    artist: string;
    /** Missing in a room that never closes. */
    startsAtMilliseconds?: number;
    guests: number;
  })[];
  highlights: {
    kind: "fullest" | "loudest" | "most_flowers" | "chattiest";
    atMilliseconds: number;
    value: number;
    songTitle?: string;
  }[];
  requests: { title: string; guests: number }[];
  changes: {
    kind: "segment_skipped" | "request_chosen" | "encore_added" | "room_changed" | "finished" | "cancelled";
    atMilliseconds: number;
  }[];
}

export interface StaffAction {
  username: string;
  action:
    | "show_scheduled"
    | "ticket_sale_changed"
    | "show_cancelled"
    | "voucher_created"
    | "recording_uploaded"
    | "recording_retried"
    | "recording_removed"
    | "programme_composed"
    | "programme_removed"
    | "room_opened"
    | "room_changed"
    | "room_company_changed"
    | "guest_song_removed"
    | "guest_songs_switched"
    | "notice_switched"
    | "season_switched"
    | "theme_chosen"
    | "theme_switched";
  subject: string;
  details: {
    title?: string;
    song?: string;
    takesGuestSongs?: boolean;
    takesLinks?: boolean;
    songs?: number;
    seats?: number;
    rightsNote?: string;
    points?: number;
    pricePoints?: number;
    capacity?: number;
    maximumUses?: number;
    isOpen?: boolean;
    channel?: NoticeChannel;
    isOn?: boolean;
    themeKey?: string;
  };
  createdAtMilliseconds: number;
}

const encode = encodeURIComponent;

/** What the Director offers to the people who run the house. */
export const house = {
  signIn: (username: string, password: string) => call<StaffMember>("POST", "/staff/session", { username, password }),
  whoAmI: () => call<StaffMember>("GET", "/staff/session"),
  readStatistics: (days: StatisticsDays) => call<HouseStatistics>("GET", `/staff/statistics?days=${days}`),
  readShowStatistics: (showId: string) => call<ShowStatisticsReport>("GET", `/staff/shows/${encode(showId)}/statistics`),
  readMemory: (showId: string) => call<ShowMemory>("GET", `/staff/shows/${encode(showId)}/memory`),
  signOut: () => call<undefined>("DELETE", "/staff/session"),
  listShows: () => call<{ serverTimeMilliseconds: number; shows: HouseShow[] }>("GET", "/staff/shows"),
  listProgrammes: () => call<{ programmes: PlannedEvening[] }>("GET", "/staff/programmes"),
  schedule: (programmeKey: string, startsAtMilliseconds: number, ticketSale?: SaleTerms) =>
    call<{ showId: string }>("POST", "/staff/shows", { programmeKey, startsAtMilliseconds, ...(ticketSale && { ticketSale }) }),
  sell: (showId: string, terms: SaleTerms) => call<undefined>("PUT", `/staff/shows/${encode(showId)}/ticket-sale`, terms),
  cancel: (showId: string) => call<undefined>("POST", `/staff/shows/${encode(showId)}/cancellation`),
  listVouchers: () => call<{ vouchers: Voucher[] }>("GET", "/staff/vouchers"),
  createVoucher: (points: number, maximumUses: number, expiresAtMilliseconds: number) =>
    call<Voucher>("POST", "/staff/vouchers", { points, maximumUses, expiresAtMilliseconds }),
  lookUpLink: (link: string) => call<LinkedTrack>("POST", "/staff/links", { link }),
  composeProgramme: (draft: ProgrammeDraft) => call<{ programmeKey: string }>("POST", "/staff/programmes", draft),
  removeProgramme: (programmeKey: string) => call<undefined>("DELETE", `/staff/programmes/${encode(programmeKey)}`),
  listRooms: () => call<{ rooms: MusicRoom[]; offersCompany: boolean }>("GET", "/staff/rooms"),
  openRoom: (room: RoomDraft) => call<{ showId: string }>("POST", "/staff/rooms", room),
  changeRoom: ({ revision, showId }: Pick<MusicRoom, "showId" | "revision">, room: RoomDraft) =>
    call<undefined>("PUT", `/staff/rooms/${encode(showId)}`, { revision, room }),
  switchGuestSongs: (showId: string, switches: GuestSongSwitches) =>
    call<undefined>("PUT", `/staff/rooms/${encode(showId)}/guest-song-switches`, switches),
  removeGuestSong: (showId: string, requestId: string) =>
    call<undefined>("DELETE", `/staff/rooms/${encode(showId)}/guest-songs/${encode(requestId)}`),
  inviteCompany: (showId: string, seats: number) => call<undefined>("PUT", `/staff/rooms/${encode(showId)}/company`, { seats }),
  listRecordings: () => call<RecordingArchive>("GET", "/staff/recordings"),
  beginRecording: (details: RecordingDetails) => call<Recording>("POST", "/staff/recordings", details),
  signUploadParts: (recordingId: string) =>
    call<{ parts: UploadPart[] }>("POST", `/staff/recordings/${encode(recordingId)}/upload-parts`),
  completeUpload: (recordingId: string) => call<Recording>("POST", `/staff/recordings/${encode(recordingId)}/completion`),
  retryRecording: (recordingId: string) => call<Recording>("POST", `/staff/recordings/${encode(recordingId)}/retry`),
  removeRecording: (recordingId: string) => call<undefined>("DELETE", `/staff/recordings/${encode(recordingId)}`),
  listNoticeSwitches: () => call<NoticeSwitches>("GET", "/staff/notice-switches"),
  switchNotice: (changed: NoticeSwitch) => call<undefined>("PUT", "/staff/notice-switches", changed),
  listSeasonSwitches: () => call<{ switches: SeasonSwitch[] }>("GET", "/staff/season-switches"),
  switchSeason: (changed: Pick<SeasonSwitch, "seasonKey" | "isOn">) => call<undefined>("PUT", "/staff/season-switches", changed),
  readWardrobe: () => call<Wardrobe>("GET", "/staff/themes"),
  chooseTheme: (chosen: Pick<ThemeChange, "showId" | "themeKey">) =>
    call<{ startsAtMilliseconds: number }>("PUT", "/staff/themes/current", chosen),
  switchTheme: ({ isOn, themeKey }: ThemeSwitch) => call<undefined>("PUT", `/staff/themes/${encode(themeKey)}`, { isOn }),
  listActions: () => call<{ actions: StaffAction[] }>("GET", "/staff/actions"),
};
