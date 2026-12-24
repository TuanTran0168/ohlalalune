import type { StageContent, StageCue } from "@ohlalalune/contracts";

export interface Guest {
  guestId: string;
  displayName: string;
  canChat: boolean;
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
}

export type TablePosition = "near_stage" | "middle" | "bar_counter";

export interface Table {
  showId: string;
  tableId: string;
  tableNumber: number;
  position: TablePosition;
  inviteCode: string;
  seats: { chairNumber: number; guestId: string; displayName: string }[];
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
  songs: { title: string; artist: string }[];
}

export interface Admission {
  admissionToken: string;
  expiresAtMilliseconds: number;
  canChat: boolean;
}

export interface VoiceAccess {
  url: string;
  token: string;
  expiresAtMilliseconds: number;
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

/** The Director answered, but said no. `code` is stable; the message is not shown. */
export class RefusedError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
  ) {
    super(`${status} ${code}`);
    this.name = "RefusedError";
  }
}

const TIMEOUT_MILLISECONDS = 8_000;

async function call<Answer>(method: string, path: string, body?: unknown): Promise<Answer> {
  const response = await fetch(`/api/v1${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(TIMEOUT_MILLISECONDS),
    cache: "no-store",
  });
  if (!response.ok) {
    const problem = (await response.json().catch(() => null)) as { code?: string } | null;
    throw new RefusedError(response.status, problem?.code ?? "unknown");
  }
  return (response.status === 204 ? undefined : await response.json()) as Answer;
}

const encode = encodeURIComponent;

export const director = {
  openGuestSession: (displayName: string, invitationCode?: string) =>
    call<Guest>("POST", "/guest-sessions", { displayName, ...(invitationCode && { invitationCode }) }),
  listShows: () => call<{ serverTimeMilliseconds: number; shows: ShowSummary[] }>("GET", "/shows"),
  readStage: (showId: string) =>
    call<{ serverTimeMilliseconds: number; cue: StageCue; content: StageContent }>("GET", `/shows/${encode(showId)}/stage`),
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
  readBackstage: () => call<Backstage>("GET", "/backstage"),
};

export type Director = typeof director;
