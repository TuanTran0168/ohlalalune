import type {
  ChatEntry,
  ClientMessage,
  CueSegment,
  Performance,
  Scene,
  ServerMessage,
  StageContent,
  StageCue,
} from "@ohlalalune/contracts";
import type { Page, WebSocketRoute } from "@playwright/test";

import type { FoundSong, GuestSongBook, Season, SetList, ShowMemory, ShowSummary, ThemeChange } from "@/api/director";

export const SHOW_ID = "show-1";
export const GUEST_ID = "guest-1";

export type SceneryKey = StageCue["sceneryKey"];

export interface Evening {
  sceneryKey?: SceneryKey;
  mode?: "once" | "loop";
  scene?: Partial<Scene>;
  current?: Partial<CueSegment>;
  next?: CueSegment;
  performances?: Record<string, Performance>;
  /** Of a room whose music follows the hour. */
  theme?: string;
  canChat?: boolean;
  hasVoice?: boolean;
  /** What was said before the guest came. The identifiers grow. */
  saidBefore?: ChatEntry[];
  /** How many connections find an instance that has not heard of the show yet. */
  instancesBehind?: number;
  /** Makes the pretended player fail with this YouTube error. */
  youTubeError?: number;
  /** The answers of the Director about old evenings. */
  ticketStubs?: object[];
  memory?: ShowMemory;
  /** The calendar, a page at a time, and the tickets this guest holds. */
  calendar?: ShowSummary[][];
  tickets?: ShowSummary[];
  seasons?: Season[];
  themes?: ThemeChange[];
  setList?: SetList;
  /** What a search for these words finds. */
  songsFor?(words: string): FoundSong[];
  /** What guests of a room that never closes asked for. */
  guestSongs?: GuestSongBook;
  /** Makes the pretended browser refuse to play by itself. */
  isAutoplayBlocked?: boolean;
  /** The video loads and does not get to playing. */
  isVideoSlow?: boolean;
}

const SCENES: Record<SceneryKey, Partial<Scene>> = {
  velvet_room: { weather: { kind: "smoke", intensity: 0.3 }, costumeKey: "crimson_ao_dai", ambienceKey: "murmuring_guests" },
  moonlit_wharf: {
    weather: { kind: "fireflies", intensity: 0.6 },
    moon: { phase: 0.32, altitude: 0.7 },
    ambienceKey: "river_night",
  },
  pine_hill: { weather: { kind: "mist", intensity: 0.6 }, costumeKey: "emerald_gown", ambienceKey: "pine_wind" },
  rainy_rooftop: {
    weather: { kind: "rain", intensity: 0.6 },
    costumeKey: "midnight_gown",
    accentColor: "#ff9ec7",
    ambienceKey: "city_rain",
  },
  lantern_porch: { weather: { kind: "petals", intensity: 0.5 }, costumeKey: "crimson_ao_dai", ambienceKey: "night_street" },
  jazz_cellar: {
    weather: { kind: "smoke", intensity: 0.5 },
    costumeKey: "midnight_gown",
    accentColor: "#7fb2ff",
    ambienceKey: "bar_counter",
  },
  sunset_terrace: { weather: { kind: "fireflies", intensity: 0.4 }, costumeKey: "linen_casual", ambienceKey: "pine_wind" },
  cloud_garden: { weather: { kind: "mist", intensity: 0.4 }, costumeKey: "linen_casual", ambienceKey: "pine_wind" },
  moon_ring_rooftop: {
    weather: { kind: "smoke", intensity: 0.3 },
    costumeKey: "champagne_gown",
    ambienceKey: "night_street",
  },
  neon_club: {
    weather: { kind: "smoke", intensity: 0.5 },
    costumeKey: "midnight_gown",
    accentColor: "#b18cff",
    ambienceKey: "bar_counter",
  },
  golden_hall: { weather: { kind: "smoke", intensity: 0.2 }, costumeKey: "champagne_gown", ambienceKey: "murmuring_guests" },
  valley_dome: { weather: { kind: "mist", intensity: 0.3 }, costumeKey: "ivory_ao_dai", ambienceKey: "pine_wind" },
  beach_evening: { weather: { kind: "clear", intensity: 0 }, costumeKey: "linen_casual", ambienceKey: "sea_waves" },
};

const LIGHTING: Performance["lighting"] = [
  { atMilliseconds: 0, colors: ["#ff9a5c", "#b3202e"], intensity: 0.9, pulseMilliseconds: 800 },
];

export const YOUTUBE_SONG: Performance = {
  title: "Tiết mục thử",
  artist: "Nhạc sĩ thử",
  source: { kind: "youtube", videoId: "aqz-KE-bpKQ", startMilliseconds: 10_000 },
  beatsPerMinute: 72,
  fallbackStagingMode: "band_interlude",
  lighting: LIGHTING,
};
export const HOUSE_SONG: Performance = {
  ...YOUTUBE_SONG,
  title: "Điệu bolero dưới trăng",
  artist: "Ban nhạc nhà",
  source: { kind: "synthesized", arrangementKey: "moon_bolero" },
};

/** Stands in for the Director, the Realtime service and YouTube. */
export class PretendedBackend {
  readonly received: ClientMessage[] = [];
  readonly requests: string[] = [];
  connections = 0;
  private socket: WebSocketRoute | null = null;
  private revision = 1;
  private cue: StageCue;
  readonly content: StageContent;

  constructor(
    private readonly page: Page,
    private readonly evening: Evening,
  ) {
    const sceneryKey = evening.sceneryKey ?? "velvet_room";
    const now = Date.now();
    this.content = {
      showId: SHOW_ID,
      title: "Đêm thử giọng",
      mode: evening.mode ?? "once",
      scenes: {
        [sceneryKey]: {
          weather: { kind: "clear", intensity: 0 },
          moon: { phase: 0.5, altitude: 0.6 },
          costumeKey: "ivory_ao_dai",
          flowerKey: "red_rose",
          ambienceKey: "murmuring_guests",
          accentColor: "#e8a96b",
          crowdSeed: 77,
          ...SCENES[sceneryKey],
          ...evening.scene,
        },
      },
      performances: evening.performances ?? { youtube: YOUTUBE_SONG, house: HOUSE_SONG },
    };
    this.cue = {
      order: [1, 0, 0],
      sceneryKey,
      ...(evening.theme && { theme: evening.theme }),
      current: {
        segmentId: "segment-1",
        kind: "waiting",
        startsAtMilliseconds: now - 30_000,
        endsAtMilliseconds: now + 600_000,
        ...evening.current,
      },
      ...(evening.next && { next: evening.next }),
    };
  }

  async open(): Promise<void> {
    await this.page.route("**/api/v1/**", (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api/v1", "");
      this.requests.push(`${request.method()} ${path}`);
      const json = (body: unknown) => route.fulfill({ json: body });
      if (path.endsWith("/stage")) return json({ serverTimeMilliseconds: Date.now(), cue: this.cue, content: this.content });
      if (path.endsWith("/set-list")) return json(this.evening.setList ?? { songs: [], dayParts: [] });
      if (path === "/seasons") return json({ serverTimeMilliseconds: Date.now(), seasons: this.evening.seasons ?? [] });
      if (path === "/themes") return json({ serverTimeMilliseconds: Date.now(), changes: this.evening.themes ?? [] });
      if (path === "/guest-sessions")
        return json({ guestId: GUEST_ID, displayName: "An", canChat: this.evening.canChat ?? true });
      if (path.endsWith("/admissions")) {
        return json({
          admissionToken: "pretended",
          expiresAtMilliseconds: Date.now() + 3_600_000,
          canChat: true,
          hasVoice: this.evening.hasVoice ?? true,
        });
      }
      if (path === "/shows") {
        const pages = this.evening.calendar ?? [[]];
        const page = Number(new URL(request.url()).searchParams.get("after") ?? 0);
        return json({
          serverTimeMilliseconds: Date.now(),
          shows: pages[page],
          ...(page + 1 < pages.length && { nextPage: String(page + 1) }),
        });
      }
      if (path === "/songs") {
        const words = new URL(request.url()).searchParams.get("words") ?? "";
        return json({ songs: this.evening.songsFor?.(words) ?? [] });
      }
      if (path === "/tickets") return json({ shows: this.evening.tickets ?? [] });
      if (path === "/ticket-stubs") return json({ ticketStubs: this.evening.ticketStubs ?? [] });
      if (path.endsWith("/memory") && this.evening.memory) return json(this.evening.memory);
      if (path.endsWith("/chat-messages")) {
        const { searchParams } = new URL(request.url());
        const said = (this.evening.saidBefore ?? []).filter(
          ({ chatMessageId, scope }) =>
            scope === searchParams.get("scope") && chatMessageId < (searchParams.get("before") ?? "~"),
        );
        return json({ messages: said.slice(-CHAT_PAGE), hasEarlier: said.length > CHAT_PAGE });
      }
      if (path.endsWith("/guest-songs") && this.evening.guestSongs) return json(this.evening.guestSongs);
      if (path.endsWith("/song-request")) {
        return request.method() === "GET"
          ? json({
              closesAtMilliseconds: Date.now() + 60_000,
              songs: [{ performanceId: "house", title: "Khúc ballad khuya", artist: "Ban nhạc nhà", requestCount: 2 }],
            })
          : route.fulfill({ status: 204 });
      }
      return route.fulfill({ status: 404, json: { code: "not_found", message: "" } });
    });
    await this.page.route("https://www.youtube.com/iframe_api", (route) =>
      route.fulfill({ contentType: "text/javascript", body: `(${pretendYouTube.toString()})(${JSON.stringify(this.evening)})` }),
    );
    await this.page.routeWebSocket("**/live", (socket) => {
      this.connections += 1;
      this.socket = socket;
      socket.onMessage((raw) => this.answer(JSON.parse(String(raw)) as ClientMessage));
    });
  }

  send(message: ServerMessage): void {
    this.socket?.send(JSON.stringify(message));
  }

  /** The next revision of the show, as after a change by the stage manager. */
  change(current: CueSegment, next?: CueSegment): void {
    this.revision += 1;
    this.cue = { ...this.cue, order: [this.revision, 0, 0], current, next };
    this.send({ type: "stage_cue", serverTimeMilliseconds: Date.now(), data: this.cue });
  }

  async disconnect(): Promise<void> {
    await this.socket?.close({ code: 1001 });
  }

  messages<Type extends ClientMessage["type"]>(type: Type): Extract<ClientMessage, { type: Type }>[] {
    return this.received.filter((message): message is Extract<ClientMessage, { type: Type }> => message.type === type);
  }

  private answer(message: ClientMessage): void {
    this.received.push(message);
    const now = Date.now();
    if (message.type === "authenticate" && this.connections <= (this.evening.instancesBehind ?? 0)) {
      this.send({ type: "error", serverTimeMilliseconds: now, data: { code: "show_not_found" } });
      void this.disconnect();
      return;
    }
    if (message.type === "authenticate") {
      this.send({
        type: "welcome",
        serverTimeMilliseconds: now,
        data: {
          guestId: GUEST_ID,
          displayName: "An",
          areaId: "area-1",
          cue: this.cue,
          content: this.content,
          pulse: { audienceCount: 128, gestures: {} },
          recentChat: [],
          canChat: this.evening.canChat ?? true,
          reportIntervalMilliseconds: 1_000,
        },
      });
    }
    if (message.type === "clock_ping") {
      this.send({
        type: "clock_pong",
        serverTimeMilliseconds: now,
        data: { ...message.data, serverReceivedAtMilliseconds: now },
      });
    }
  }
}

/** As many as the Director answers with. */
const CHAT_PAGE = 40;
const HOUR = 3_600_000;

export const listed = (showId: string, title: string, details: Partial<ShowSummary> = {}): ShowSummary => ({
  showId,
  title,
  mode: "once",
  sceneryKey: "velvet_room",
  accentColor: "#e8a96b",
  doorsOpenAtMilliseconds: Date.now() + HOUR,
  startsAtMilliseconds: Date.now() + 2 * HOUR,
  durationMilliseconds: HOUR,
  songTitles: ["Điệu bolero dưới trăng", "Khúc ballad khuya"],
  genreKeys: ["bolero", "ballad"],
  ...details,
});

/** Runs inside the page instead of YouTube's own script. */
export function pretendYouTube(evening: { youTubeError?: number; isAutoplayBlocked?: boolean; isVideoSlow?: boolean }): void {
  interface Events {
    onReady(): void;
    onStateChange(event: { data: number }): void;
    onError(event: { data: number }): void;
    onAutoplayBlocked(): void;
    onApiChange(): void;
  }
  class Player {
    private seconds: number;
    private playedAt = 0;
    private isPlaying = false;
    private hasStarted = false;
    private readonly frame = document.createElement("iframe");
    readonly calls: string[] = [];

    constructor(
      element: HTMLElement,
      private readonly options: { playerVars: { start: number }; events: Events },
    ) {
      this.seconds = options.playerVars.start;
      this.frame.title = "YouTube";
      if (!element.closest(".trackTrial")) (window as unknown as { player: Player }).player = this;
      element.replaceWith(this.frame);
      setTimeout(
        () => (evening.youTubeError ? options.events.onError({ data: evening.youTubeError }) : options.events.onReady()),
        50,
      );
    }
    playVideo(): void {
      if (evening.isAutoplayBlocked && !this.isPlaying) this.options.events.onAutoplayBlocked();
      else if (evening.isVideoSlow) this.options.events.onStateChange({ data: 3 });
      else this.press(true);
    }
    /** What the guest does with the buttons of the player. */
    press(isPlaying: boolean): void {
      this.seconds = this.getCurrentTime();
      this.playedAt = performance.now();
      this.isPlaying = isPlaying;
      this.options.events.onStateChange({ data: isPlaying ? 1 : 2 });
      if (!isPlaying || this.hasStarted) return;
      this.hasStarted = true;
      this.options.events.onApiChange();
    }
    /** As the real one: captions are a module that comes after the start. */
    getOptions(): string[] {
      return this.hasStarted ? ["captions"] : [];
    }
    getOption(): unknown {
      return [{ languageCode: "en" }, { languageCode: "vi" }];
    }
    setOption(_module: string, _option: string, track: { languageCode?: string }): void {
      this.calls.push(`captions ${track.languageCode ?? "off"}`);
    }
    /** The song stands still, and the player says nothing about it. */
    advertise(): void {
      this.seconds = this.getCurrentTime();
      this.isPlaying = false;
    }
    seekTo(seconds: number): void {
      this.calls.push(`seek ${seconds}`);
      this.seconds = seconds;
      this.playedAt = performance.now();
    }
    getCurrentTime(): number {
      return this.seconds + (this.isPlaying ? (performance.now() - this.playedAt) / 1000 : 0);
    }
    getDuration(): number {
      return 226.1;
    }
    getVideoData() {
      // As the real one: whose channel it is comes with the first second of the video.
      return { title: "Bài trên kênh chính thức", author: this.isPlaying ? "Kênh của nghệ sĩ" : "" };
    }
    mute(): void {
      this.calls.push("mute");
    }
    unMute(): void {
      this.calls.push("unMute");
    }
    setVolume(volume: number): void {
      this.calls.push(`volume ${volume}`);
    }
    destroy(): void {
      this.frame.remove();
    }
  }
  const page = window as unknown as { YT: unknown; onYouTubeIframeAPIReady?: () => void };
  page.YT = { Player };
  page.onYouTubeIframeAPIReady?.();
}

export async function openEvening(page: Page, evening: Evening = {}): Promise<PretendedBackend> {
  const backend = new PretendedBackend(page, evening);
  await backend.open();
  await page.goto(`/shows/${SHOW_ID}`);
  return backend;
}

export async function goIn(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Vào thẳng" }).click();
  await page.getByRole("button", { name: "Tắt tiếng" }).waitFor();
  // Known only from the welcome. What is sent before it would be lost.
  await page.getByText("128 khách").waitFor({ state: "attached" });
}

/** Looks through the page at a grid of points inside the player. */
export const coveredBy = (page: Page) =>
  page.evaluate(() => {
    const screen = document.querySelector(".screen");
    const area = screen?.getBoundingClientRect();
    if (!screen || !area || area.width < 200 || area.height < 200) return ["the player is missing or too small"];
    if (area.left < 0 || area.top < 0 || area.right > innerWidth || area.bottom > innerHeight) return ["the player is cut off"];
    const others = new Set<string>();
    for (let row = 0; row <= 12; row += 1) {
      for (let column = 0; column <= 12; column += 1) {
        const x = area.left + 1 + ((area.width - 2) * column) / 12;
        const y = area.top + 1 + ((area.height - 2) * row) / 12;
        // Elements that ignore the pointer would be missed, so all are asked for.
        for (const element of document.querySelectorAll<HTMLElement>("main *")) {
          if (screen.contains(element) || element.contains(screen) || element.tagName === "CANVAS") continue;
          // What was scrolled out of a panel is not seen. The panel itself is looked at like everything else.
          const panel = element.parentElement?.closest(".dock");
          const boxes = [element, ...(panel ? [panel] : [])].map((part) => part.getBoundingClientRect());
          const isThere = boxes.every((box) => x > box.left && x < box.right && y > box.top && y < box.bottom);
          if (isThere) others.add(element.className || element.tagName);
        }
      }
    }
    return [...others];
  });
