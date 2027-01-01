import type { RoomPulse, StageContent, StageCue, TableView } from "@ohlalalune/contracts";

import { call } from "./call";

export { RefusedError } from "./call";

export interface Guest {
  guestId: string;
  displayName: string;
  canChat: boolean;
}

export interface PartOfToday {
  theme: string;
  sceneryKey: StageCue["sceneryKey"];
  startsAtMilliseconds: number;
}

export interface ShowSummary {
  showId: string;
  title: string;
  mode: "once" | "loop";
  sceneryKey: StageCue["sceneryKey"];
  accentColor: string;
  doorsOpenAtMilliseconds: number;
  startsAtMilliseconds: number;
  durationMilliseconds: number;
  songTitles: string[];
  /** What is sung most comes first. */
  genreKeys: string[];
  /** What an always-open room plays now. */
  currentSongTitle?: string;
  /** Of a room whose music follows the hour. The part of this moment comes first. */
  dayParts?: PartOfToday[];
  /** Missing when the show is free. */
  ticketPricePoints?: number;
  ticketsRemaining?: number;
}

/** The lounge is decorated from the first moment until just before the last. */
export interface Season {
  seasonKey: "christmas" | "tet" | "mid_autumn" | "valentine" | "womens_day" | "summer" | "halloween" | "daisies";
  startsAtMilliseconds: number;
  endsAtMilliseconds: number;
}

/** What the house, or one room, is drawn with from a moment on. */
export interface ThemeChange {
  /** Missing for the whole house. */
  showId?: string;
  /** Missing where a room follows the house again. This page may be too old to know it. */
  themeKey?: string;
  startsAtMilliseconds: number;
}

export interface CalendarPage {
  serverTimeMilliseconds: number;
  shows: ShowSummary[];
  /** Missing on the last page. */
  nextPage?: string;
}

export interface WalletBalance {
  points: number;
  hasWelcomeGift: boolean;
}

export interface TicketOrder {
  orderId: string;
  showId: string;
  pricePoints: number;
  status: "awaiting_payment" | "issued" | "declined" | "expired" | "withdrawn" | "refunding" | "refunded";
  /** The guest has been inside with it, so it cannot be returned. */
  isAdmitted: boolean;
}

export interface TicketSale {
  pricePoints: number;
  capacity: number;
  remaining: number;
  isOpen: boolean;
  /** The guest's own newest order. */
  order?: TicketOrder;
}

export type TablePosition = TableView["position"];

/** A table as the guests who may invite others to it see it. */
export interface Table extends TableView {
  showId: string;
  inviteCode: string;
}

export type DedicationKey = "" | "for_my_love" | "for_my_friends" | "for_my_parents" | "for_someone_far_away" | "for_myself";

export interface RequestBook {
  closesAtMilliseconds?: number;
  ownPerformanceId?: string;
  ownDedicationKey?: DedicationKey;
  songs: { performanceId: string; title: string; artist: string; requestCount: number }[];
}

export interface TicketStub {
  showId: string;
  showTitle: string;
  startsAtMilliseconds: number;
  sceneryKey: string;
  accentColor: string;
  tableNumber?: number;
  chairNumber?: number;
  /** The evening can be lived through again. */
  isRemembered: boolean;
  songs: { title: string; artist: string }[];
}

/** What the whole room did during a few seconds. */
export interface Moment {
  atMilliseconds: number;
  pulse: RoomPulse;
}

export interface ShowMemory {
  content: StageContent;
  /** One for each part of the evening, in order; the last one is its end. */
  cues: StageCue[];
  moments: Moment[];
}

export interface Admission {
  admissionToken: string;
  expiresAtMilliseconds: number;
  canChat: boolean;
  /** Whether this house offers voice at its tables. */
  hasVoice: boolean;
}

export interface VoiceAccess {
  url: string;
  token: string;
  expiresAtMilliseconds: number;
}

export type NoticeKind = "ticket_issued" | "evening_reminder" | "evening_cancelled" | "place_free" | "favourite_song";

export interface Notice {
  noticeId: string;
  kind: NoticeKind;
  showId: string;
  showTitle: string;
  /** Only when it is about a song. */
  songTitle?: string;
  startsAtMilliseconds: number;
  createdAtMilliseconds: number;
  isSeen: boolean;
}

/** One line of a set list. While guests still choose the song it has only its hour. */
export interface ListedSong {
  performanceId?: string;
  title?: string;
  artist?: string;
  genreKey?: string;
  startsAtMilliseconds: number;
  endsAtMilliseconds: number;
  isOpenToRequests?: boolean;
}

export interface SetList {
  songs: ListedSong[];
  /** Empty in a room whose music does not follow the hour. */
  dayParts: PartOfToday[];
}

/** Where a song can be heard first. */
export interface SongHearing {
  showId: string;
  showTitle: string;
  mode: "once" | "loop";
  /** Is over while the song is sung. */
  atMilliseconds: number;
}

export interface FoundSong {
  title: string;
  artist: string;
  /** Soonest first, and never empty. */
  hearings: SongHearing[];
}

/** A song the guest was there for, for at least half of it. */
export interface HeardSong {
  heardSongId: string;
  title: string;
  artist: string;
  /** The room or evening where it was heard last. */
  showTitle: string;
  heardAtMilliseconds: number;
  times: number;
  /** Missing when the guest does not like it. */
  favouriteSongId?: string;
  /** Missing when no open show has it. */
  hearing?: SongHearing;
}

export interface ListeningDiary {
  /** False while the house keeps no diaries. */
  isOffered: boolean;
  isKept: boolean;
  songs: HeardSong[];
}

export interface FavouriteSong {
  favouriteSongId: string;
  title: string;
  artist: string;
  /** Missing when no open show has it. */
  hearing?: SongHearing;
}

export interface RoomSong {
  performanceId: string;
  title: string;
  artist: string;
  genreKey?: string;
  durationMilliseconds: number;
}

/** A song that a guest asked for, on stage or still to come. */
export interface QueuedSong {
  requestId: string;
  title: string;
  artist: string;
  startsAtMilliseconds: number;
  endsAtMilliseconds: number;
  isMine: boolean;
}

export interface GuestSongSwitches {
  takesGuestSongs: boolean;
  takesLinks: boolean;
}

/** What can be asked for in a room that never closes, and what was. */
export interface GuestSongBook extends GuestSongSwitches {
  songs: RoomSong[];
  queue: QueuedSong[];
  maximumWaiting: number;
}

/** What a link leads to. */
export interface LinkedTrack {
  provider: string;
  isPlayable: boolean;
  trackId?: string;
  title: string;
  artist?: string;
  /** Missing when only the player knows it. */
  durationMilliseconds?: number;
  similar: RoomSong[];
}

export type AskedSong = { performanceId: string } | { link: string; durationMilliseconds: number };

/** Something somebody said earlier. Without a name when that guest was forgotten. */
export interface KeptMessage {
  chatMessageId: string;
  guestId?: string;
  displayName?: string;
  text: string;
  sentAtMilliseconds: number;
}

/** What a guest asked to be told about: the hour of a free show, or a place in one that is sold out. */
export type ShowWish = "reminder" | "place";

export interface Mailbox {
  /** False where no mail server is connected. */
  isOffered: boolean;
  address?: string;
  isConfirmed: boolean;
}

/** A browser that wants to be told, as it describes itself. */
export interface PushDevice {
  endpoint: string;
  publicKey: string;
  secret: string;
  timeZone: string;
}

export type ReportReason = "insult" | "harassment" | "spam" | "sexual" | "other";

export interface RealtimeServer {
  instanceId: string;
  connections: number;
  messagesPerSecond: number;
  driftP95Milliseconds: number;
  /** 0 is calm; 3 sheds everything but the show itself. */
  loadLevel: number;
}

export interface Backstage {
  measuredAtMilliseconds: number;
  directorInstance: string;
  isRealtimeKnown: boolean;
  outboxBacklog: number;
  oldestUnsentMilliseconds: number;
  databaseLatencyMilliseconds: number;
  shows: { showId: string; title: string; revision: number; conductedBy: string }[];
  realtimeServers: RealtimeServer[];
}

const encode = encodeURIComponent;

export const director = {
  openGuestSession: (displayName: string, invitationCode?: string) =>
    call<Guest>("POST", "/guest-sessions", { displayName, ...(invitationCode && { invitationCode }) }),
  listShows: (page = "") => call<CalendarPage>("GET", page ? `/shows?after=${encode(page)}` : "/shows"),
  listTickets: () => call<{ shows: ShowSummary[] }>("GET", "/tickets"),
  listSeasons: () => call<{ serverTimeMilliseconds: number; seasons: Season[] }>("GET", "/seasons"),
  /** In the order in which they start. */
  listThemes: () => call<{ serverTimeMilliseconds: number; changes: ThemeChange[] }>("GET", "/themes"),
  readStage: (showId: string) =>
    call<{ serverTimeMilliseconds: number; cue: StageCue; content: StageContent }>("GET", `/shows/${encode(showId)}/stage`),
  readShow: (showId: string) => call<ShowSummary>("GET", `/shows/${encode(showId)}`),
  calendarUrl: (showId: string) => `/api/v1/shows/${encode(showId)}/calendar.ics`,
  admit: (showId: string) => call<Admission>("POST", `/shows/${encode(showId)}/admissions`),
  openTable: (showId: string, position: TablePosition) => call<Table>("POST", `/shows/${encode(showId)}/tables`, { position }),
  readInvitation: (inviteCode: string) => call<Table>("GET", `/table-invitations/${encode(inviteCode)}`),
  takeSeat: (tableId: string, inviteCode: string, chairNumber = 0) =>
    call<Table>("PUT", `/tables/${encode(tableId)}/seat`, { inviteCode, chairNumber }),
  leaveSeat: (tableId: string) => call<undefined>("DELETE", `/tables/${encode(tableId)}/seat`),
  openVoice: (tableId: string) => call<VoiceAccess>("POST", `/tables/${encode(tableId)}/voice-access`),
  readRequestBook: (showId: string) => call<RequestBook>("GET", `/shows/${encode(showId)}/song-request`),
  requestSong: (showId: string, performanceId: string, dedicationKey: DedicationKey) =>
    call<undefined>("PUT", `/shows/${encode(showId)}/song-request`, { performanceId, dedicationKey }),
  blockGuest: (guestId: string) => call<undefined>("PUT", `/blocked-guests/${encode(guestId)}`),
  unblockGuest: (guestId: string) => call<undefined>("DELETE", `/blocked-guests/${encode(guestId)}`),
  reportMessage: (chatMessageId: string, reason: ReportReason) =>
    call<undefined>("POST", "/chat-reports", { chatMessageId, reason }),
  listTicketStubs: () => call<{ ticketStubs: TicketStub[] }>("GET", "/ticket-stubs"),
  readMemory: (showId: string) => call<ShowMemory>("GET", `/shows/${encode(showId)}/memory`),
  readWallet: () => call<WalletBalance>("GET", "/wallet"),
  takeWelcomeGift: () => call<undefined>("POST", "/wallet/welcome-gift"),
  redeemVoucher: (code: string) => call<{ points: number }>("POST", "/wallet/voucher-redemptions", { code }),
  readTicketSale: (showId: string) => call<TicketSale>("GET", `/shows/${encode(showId)}/ticket-sale`),
  buyTicket: (orderId: string, showId: string, pricePoints: number) =>
    call<TicketOrder>("PUT", `/ticket-orders/${encode(orderId)}`, { showId, pricePoints }),
  readTicketOrder: (orderId: string) => call<TicketOrder>("GET", `/ticket-orders/${encode(orderId)}`),
  returnTicket: (orderId: string) => call<TicketOrder>("DELETE", `/ticket-orders/${encode(orderId)}`),
  listNotices: () => call<{ notices: Notice[] }>("GET", "/notices"),
  markNoticesSeen: () => call<undefined>("POST", "/notices/seen"),
  listShowWishes: () => call<{ wishes: { showId: string; wish: ShowWish }[] }>("GET", "/show-wishes"),
  wishForShow: (showId: string, wish: ShowWish) => call<undefined>("PUT", `/shows/${encode(showId)}/wish`, { wish }),
  dropShowWish: (showId: string) => call<undefined>("DELETE", `/shows/${encode(showId)}/wish`),
  readMailbox: () => call<Mailbox>("GET", "/mailbox"),
  putMailbox: (address: string, timeZone: string) => call<undefined>("PUT", "/mailbox", { address, timeZone }),
  confirmMailbox: (code: string) => call<undefined>("POST", "/mailbox/confirmation", { code }),
  removeMailbox: () => call<undefined>("DELETE", "/mailbox"),
  searchSongs: (words: string) => call<{ songs: FoundSong[] }>("GET", `/songs?words=${encode(words)}`),
  listFavouriteSongs: () => call<{ songs: FavouriteSong[] }>("GET", "/favourite-songs"),
  readListeningDiary: () => call<ListeningDiary>("GET", "/listening-diary"),
  switchListeningDiary: (isKept: boolean) => call<undefined>("PUT", "/listening-diary", { isKept }),
  clearListeningDiary: () => call<undefined>("DELETE", "/listening-diary"),
  removeHeardSong: (heardSongId: string) => call<undefined>("DELETE", `/listening-diary/songs/${encode(heardSongId)}`),
  likeHeardSong: (heardSongId: string) =>
    call<{ favouriteSongId: string }>("PUT", `/listening-diary/songs/${encode(heardSongId)}/favourite`),
  listFavouriteSongsOfShow: (showId: string, revision: number) =>
    call<{ songs: { performanceId: string; favouriteSongId: string }[] }>(
      "GET",
      `/shows/${encode(showId)}/favourite-songs?revision=${revision}`,
    ),
  readSetList: (showId: string, revision: number) =>
    call<SetList>("GET", `/shows/${encode(showId)}/set-list?revision=${revision}`),
  readGuestSongs: (showId: string, revision: number) =>
    call<GuestSongBook>("GET", `/shows/${encode(showId)}/guest-songs?revision=${revision}`),
  lookUpLink: (showId: string, link: string) => call<LinkedTrack>("POST", `/shows/${encode(showId)}/guest-songs/links`, { link }),
  askForSong: (showId: string, song: AskedSong) =>
    call<{ requestId: string; startsAtMilliseconds: number; revision: number }>(
      "POST",
      `/shows/${encode(showId)}/guest-songs`,
      song,
    ),
  takeBackSong: (showId: string, requestId: string) =>
    call<undefined>("DELETE", `/shows/${encode(showId)}/guest-songs/${encode(requestId)}`),
  likeSong: (showId: string, performanceId: string) =>
    call<{ favouriteSongId: string }>("PUT", `/shows/${encode(showId)}/favourite-songs/${encode(performanceId)}`),
  dropFavouriteSong: (favouriteSongId: string) => call<undefined>("DELETE", `/favourite-songs/${encode(favouriteSongId)}`),
  /** The newest messages, or those right before one of them. */
  readChatHistory: (showId: string, scope: "area" | "table", before?: string) =>
    call<{ messages: KeptMessage[]; hasEarlier: boolean }>(
      "GET",
      `/shows/${encode(showId)}/chat-messages?scope=${scope}${before ? `&before=${encode(before)}` : ""}`,
    ),
  readPushKey: () => call<{ publicKey?: string }>("GET", "/push"),
  putPushDevice: (device: PushDevice) => call<undefined>("PUT", "/push/device", device),
  removePushDevice: (endpoint: string) => call<undefined>("POST", "/push/device/removal", { endpoint }),
  cancelMail: (code: string) => call<undefined>("POST", "/mailbox/cancellation", { code }),
  readBackstage: () => call<Backstage>("GET", "/backstage"),
};

export type Director = typeof director;
