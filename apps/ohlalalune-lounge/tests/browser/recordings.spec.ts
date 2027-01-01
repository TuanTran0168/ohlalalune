import { expect, type Page, test } from "@playwright/test";

import { pretendYouTube } from "./pretendedBackend";

const PART_BYTES = 16 << 20;
const GIGABYTE = 1_000_000_000;

interface StoredRecording {
  recordingId: string;
  title: string;
  status: string;
  sizeBytes: number;
  [detail: string]: unknown;
}

/** The Director and the object store behind it, as the staff see them. */
class PretendedArchive {
  readonly bodies: Record<string, unknown>[] = [];
  readonly arrived = new Set<number>();
  /** How many parts get lost on the way. */
  lostParts = 0;
  recordings: StoredRecording[] = [];
  programmes: object[] = [];

  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.route("**/ohlalalune-originals/**", (route) => {
      if ((this.lostParts -= 1) >= 0) return route.abort("connectionreset");
      this.arrived.add(Number(new URL(route.request().url()).searchParams.get("partNumber")));
      return route.fulfill({ status: 200 });
    });
    await this.page.route("**/api/v1/staff/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api/v1/staff", "");
      const [status, json] = this.answer(`${request.method()} ${path}`, request.postDataJSON());
      return route.fulfill(json ? { status, json } : { status });
    });
    await this.page.goto("/admin");
  }

  private answer(route: string, body: Record<string, unknown>): [number, object?] {
    if (route === "GET /session") {
      const permissions = ["view_house", "schedule_shows", "manage_recordings"];
      return [200, { username: "lan", role: "manager", permissions }];
    }
    if (route === "GET /shows") return [200, { serverTimeMilliseconds: Date.now(), shows: [] }];
    if (route === "GET /programmes") return [200, { programmes: this.programmes }];
    if (route === "GET /recordings") {
      return [200, { recordings: this.recordings, usedBytes: GIGABYTE, limitBytes: 8 * GIGABYTE, maximumBytes: GIGABYTE }];
    }
    if (body) this.bodies.push(body);
    const [recording] = this.recordings;
    if (route === "POST /recordings") {
      const begun = recordingOf({ title: String(body.title), status: "uploading", sizeBytes: Number(body.sizeBytes) });
      this.recordings = [begun];
      return [201, begun];
    }
    if (route.endsWith("/upload-parts") && recording) return [200, { parts: this.missingParts(recording.sizeBytes) }];
    if (route.endsWith("/completion") && recording) {
      if (this.missingParts(recording.sizeBytes).length > 0) return [409, { code: "upload_incomplete" }];
      recording.status = "processing";
      return [200, recording];
    }
    if (route.endsWith("/retry") && recording) {
      Object.assign(recording, { status: "processing", canRetry: false, failureReason: undefined });
      return [200, recording];
    }
    if (route.startsWith("DELETE /recordings/")) this.recordings = [];
    if (route === "POST /programmes") {
      this.programmes = [{ ...PROGRAMME, title: body.title }];
      return [201, { programmeKey: PROGRAMME.programmeKey }];
    }
    if (route.startsWith("DELETE /programmes/")) this.programmes = [];
    return [204];
  }

  private missingParts(sizeBytes: number) {
    return Array.from({ length: Math.ceil(sizeBytes / PART_BYTES) }, (_, index) => ({
      partNumber: index + 1,
      offsetBytes: index * PART_BYTES,
      sizeBytes: Math.min(PART_BYTES, sizeBytes - index * PART_BYTES),
      url: `/ohlalalune-originals/song-1?partNumber=${index + 1}`,
    })).filter(({ partNumber }) => !this.arrived.has(partNumber));
  }
}

const recordingOf = (details: Partial<StoredRecording>): StoredRecording => ({
  recordingId: "song-1",
  title: "Khúc hát của An",
  artist: "An",
  status: "ready",
  sizeBytes: 48_000_000,
  canRetry: false,
  isInUse: false,
  createdAtMilliseconds: Date.now(),
  ...details,
});

const PROGRAMME = {
  programmeKey: "own-1",
  title: "",
  sceneryKeys: ["velvet_room"],
  durationMilliseconds: 300_000,
  songTitles: ["Khúc hát của An"],
  canSellTickets: true,
  isComposed: true,
};

const hasNoSidewaysScroll = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/** Several megabytes and a lost connection: a busy machine needs a while. */
const UPLOAD_LIMIT = 20_000;

test("a song is uploaded over a bad connection", async ({ page }) => {
  const archive = new PretendedArchive(page);
  archive.lostParts = 1;
  await archive.open();
  await page.getByRole("tab", { name: "Bản thu" }).click();
  await page.getByLabel("File video hoặc âm thanh").setInputFiles({
    name: "khuc-hat.mp4",
    mimeType: "video/mp4",
    buffer: Buffer.alloc(PART_BYTES + 5),
  });
  await expect(page.getByLabel("Tên bài")).toHaveValue("khuc-hat");
  await page.getByLabel("Tên bài").fill("Khúc hát của An");
  await page.getByLabel("Người trình bày").fill("An");
  await page.getByLabel("Vì sao được dùng bản này").fill("Tự hát");
  await page.getByRole("button", { name: "Tải lên" }).click();
  expect(archive.bodies).toEqual([]); // the right has to be confirmed first
  await page.getByLabel("Tôi có quyền", { exact: false }).check();
  await page.getByRole("button", { name: "Tải lên" }).click();

  const slip = page.getByRole("article", { name: "Khúc hát của An" });
  await expect(slip.getByText("Đang xử lý")).toBeVisible({ timeout: UPLOAD_LIMIT });
  expect([...archive.arrived].sort()).toEqual([1, 2]);
  expect(archive.bodies[0]).toEqual({
    title: "Khúc hát của An",
    artist: "An",
    rightsNote: "Tự hát",
    hasRights: true,
    sizeBytes: PART_BYTES + 5,
  });
  expect(await hasNoSidewaysScroll(page)).toBe(true);

  Object.assign(archive.recordings[0] ?? {}, { status: "failed", failureReason: "broken", canRetry: true });
  await expect(slip.getByText("Không đọc được file.", { exact: false })).toBeVisible();
  await slip.getByRole("button", { name: "Thử lại" }).click();
  await expect(slip.getByText("Đang xử lý")).toBeVisible();
  await slip.getByRole("button", { name: "Xóa" }).click();
  await slip.getByRole("button", { name: "Bấm lần nữa để xóa hẳn" }).click({ delay: 600 });
  await expect(page.getByText("Kho còn trống.", { exact: false })).toBeVisible();
});

test("no tab lies on top of another", async ({ page }) => {
  await new PretendedArchive(page).open();
  const tabs = await page.getByRole("tab").all();
  const boxes = await Promise.all(tabs.map((tab) => tab.evaluate((element) => element.scrollWidth <= element.clientWidth)));
  expect(boxes).toEqual(tabs.map(() => true));
});

test("an upload is continued after the page was closed", async ({ page }) => {
  const archive = new PretendedArchive(page);
  archive.recordings = [recordingOf({ status: "uploading", sizeBytes: PART_BYTES + 5 })];
  archive.arrived.add(1);
  await archive.open();
  await page.getByRole("tab", { name: "Bản thu" }).click();
  const resume = page.getByLabel("Chưa tải xong.", { exact: false });
  await resume.setInputFiles({ name: "other.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(3) });
  await expect(page.getByText("Không phải file cũ", { exact: false })).toBeVisible();
  await resume.setInputFiles({ name: "khuc-hat.mp4", mimeType: "video/mp4", buffer: Buffer.alloc(PART_BYTES + 5) });
  await expect(page.getByText("Đang xử lý")).toBeVisible();
});

test("an evening is put together", async ({ page }) => {
  const archive = new PretendedArchive(page);
  archive.recordings = [recordingOf({ kind: "video", durationMilliseconds: 180_000 })];
  await archive.open();
  await page.getByRole("tab", { name: "Soạn chương trình" }).click();
  await expect(page.getByRole("button", { name: "Lưu chương trình" })).toBeDisabled();
  await page.getByLabel("Tên đêm diễn").fill("Đêm của An");
  await page.getByLabel("Hầm jazz").check();
  await page.getByLabel("Lời chào mở màn").fill("Chào bạn");
  await page.getByLabel("Thêm bài").selectOption("late_ballad");
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page.getByLabel("Thêm bài").selectOption("song-1");
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page.getByRole("button", { name: "Đưa “Khúc hát của An” lên trước" }).click();
  await page.getByLabel("Cách trình chiếu").selectOption("blended_video");
  await page.getByLabel("Lời dẫn trước bài kế tiếp").fill("Tiếp theo, ban nhạc nhà");
  await page.getByRole("combobox", { name: /^Ca sĩ/ }).selectOption("man");
  await page.getByLabel("Bài để dành").selectOption("moon_bolero");
  await page.getByRole("button", { name: "Để dành" }).click();
  await expect(page.getByRole("list", { name: "Bài hát thêm" })).toContainText("Điệu bolero dưới trăng");
  expect(await hasNoSidewaysScroll(page)).toBe(true);
  // Looking something up in another tab does not cost the evening.
  await page.getByRole("tab", { name: "Bản thu" }).click();
  await page.getByRole("tab", { name: "Soạn chương trình" }).click();
  await page.getByRole("button", { name: "Lưu 2 bài, 4:30" }).click();
  await expect(page.getByText("Đã lưu.", { exact: false })).toBeVisible();
  expect(archive.bodies[0]).toEqual({
    title: "Đêm của An",
    sceneryKeys: ["velvet_room", "jazz_cellar"],
    openingCaption: "Chào bạn",
    closingCaption: "",
    songs: [
      { recordingId: "song-1", mood: "warm", stagingMode: "blended_video", captionAfter: "Tiếp theo, ban nhạc nhà" },
      {
        arrangementKey: "late_ballad",
        title: "Khúc ballad khuya",
        artist: "Ban nhạc nhà",
        genreKey: "ballad",
        mood: "warm",
        singer: "man",
      },
    ],
    encore: {
      arrangementKey: "moon_bolero",
      title: "Điệu bolero dưới trăng",
      artist: "Ban nhạc nhà",
      genreKey: "bolero",
      mood: "warm",
    },
  });

  const slip = page.getByRole("article", { name: "Đêm của An" });
  await slip.getByRole("button", { name: "Xóa chương trình" }).click();
  await slip.getByRole("button", { name: "Bấm lần nữa để xóa" }).click({ delay: 600 });
  await expect(page.getByText("Chưa có chương trình nào tự soạn.")).toBeVisible();
});

const LINK = "https://youtu.be/3mY-cD25lPs?si=abc";
const FROM_YOUTUBE = {
  provider: "youtube",
  isPlayable: true,
  trackId: "3mY-cD25lPs",
  title: "Bài trên kênh chính thức",
  similar: [],
};

const pretendToBeYouTube = (page: Page, evening: { youTubeError?: number } = {}) =>
  page.route("https://www.youtube.com/iframe_api", (route) =>
    route.fulfill({ contentType: "text/javascript", body: `(${pretendYouTube.toString()})(${JSON.stringify(evening)})` }),
  );

async function pasteLink(page: Page, answer: object, status = 200): Promise<PretendedArchive> {
  const archive = new PretendedArchive(page);
  await archive.open();
  await page.route("**/api/v1/staff/links", (route) => route.fulfill({ status, json: answer }));
  await page.getByRole("tab", { name: "Soạn chương trình" }).click();
  await page.getByLabel("Dán link bài hát").fill(LINK);
  await page.getByRole("button", { name: "Xem bài" }).click();
  return archive;
}

test("a link from YouTube becomes a song", async ({ page }) => {
  await pretendToBeYouTube(page);
  const archive = await pasteLink(page, FROM_YOUTUBE);
  await page.getByLabel("Tên đêm diễn").fill("Đêm ballad");
  await expect(page.locator(".linkTrial iframe")).toBeVisible();
  await expect(page.getByLabel("Người trình bày")).toHaveValue("");
  await page.getByLabel("Tên bài").fill("Vì em tất cả");
  await page.evaluate(() => (window as unknown as { player: { press(isPlaying: boolean): void } }).player.press(true));
  await expect(page.getByLabel("Người trình bày")).toHaveValue("Kênh của nghệ sĩ");
  await expect(page.getByLabel("Tên bài")).toHaveValue("Vì em tất cả");
  await page.getByRole("button", { name: "Thêm bài, 3:46" }).click();
  await expect(page.getByLabel("Dán link bài hát")).toHaveValue("");
  // YouTube forbids drawing into its picture.
  await expect(page.getByLabel("Cách trình chiếu").getByRole("option")).toHaveText(["Màn chiếu lớn", "Ca sĩ đứng cạnh màn hình"]);
  expect(await hasNoSidewaysScroll(page)).toBe(true);
  await page.getByRole("button", { name: "Lưu 1 bài, 3:46" }).click();
  await expect(page.getByText("Đã lưu.", { exact: false })).toBeVisible();
  expect(archive.bodies[0]).toMatchObject({
    songs: [
      {
        videoId: "3mY-cD25lPs",
        durationMilliseconds: 226_000,
        title: "Vì em tất cả",
        artist: "Kênh của nghệ sĩ",
        mood: "warm",
        stagingMode: "big_screen",
      },
    ],
  });
});

const PRETENDED_SOUNDCLOUD = `window.SC = { Widget: () => ({
  bind: (event, listener) => event === "ready" && setTimeout(listener, 50),
  getDuration: (answer) => answer(213_400),
  play() {}, seekTo() {}, setVolume() {},
}) };`;

test("a link from SoundCloud becomes a song too", async ({ page }) => {
  await page.route("https://w.soundcloud.com/player/api.js", (route) =>
    route.fulfill({ contentType: "text/javascript", body: PRETENDED_SOUNDCLOUD }),
  );
  await page.route("https://w.soundcloud.com/player/?**", (route) =>
    route.fulfill({ contentType: "text/html", body: "<p>a player</p>" }),
  );
  const track = { provider: "soundcloud", isPlayable: true, trackId: "293", title: "Flickermood", artist: "Forss", similar: [] };
  const archive = await pasteLink(page, track);
  await page.getByLabel("Tên đêm diễn").fill("Đêm điện tử");
  await expect(page.getByLabel("Người trình bày")).toHaveValue("Forss");
  await page.getByRole("button", { name: "Thêm bài, 3:33" }).click();
  await page.getByRole("button", { name: "Lưu 1 bài, 3:33" }).click();
  await expect(page.getByText("Đã lưu.", { exact: false })).toBeVisible();
  expect(archive.bodies[0]).toMatchObject({
    songs: [{ provider: "soundcloud", trackId: "293", durationMilliseconds: 213_000, title: "Flickermood", artist: "Forss" }],
  });
});

test("a place that cannot be listened to together says why", async ({ page }) => {
  await pasteLink(page, { provider: "spotify", isPlayable: false, title: "Khúc ballad", similar: [] });
  await expect(page.getByText("Nơi có bài này không cho cả phòng nghe chung", { exact: false })).toBeVisible();
  await expect(page.getByRole("link", { name: "Tìm bản khác của bài này" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm bài,", exact: false })).toHaveCount(0);
  expect(await hasNoSidewaysScroll(page)).toBe(true);
});

test("a link that leads to no song is refused", async ({ page }) => {
  await pasteLink(page, { code: "unknown_link" }, 400);
  await expect(page.getByText("Chưa nhận ra link này", { exact: false })).toBeVisible();
});

test("a video that its owner keeps on YouTube cannot be chosen", async ({ page }) => {
  await pretendToBeYouTube(page, { youTubeError: 150 });
  await pasteLink(page, FROM_YOUTUBE);
  await expect(page.getByText("chủ bài không cho phát", { exact: false })).toBeVisible();
  await expect(page.getByRole("button", { name: "Thêm bài,", exact: false })).toHaveCount(0);
});

const MANY = `Danh sách tối nay:
1. Flickermood https://youtu.be/aaaaaaaaaaa
2. Một bài trên Spotify: https://open.spotify.com/track/xyz
3. https://youtu.be/bbbbbbbbbbb,
4. lại bài đầu https://www.youtube.com/watch?v=aaaaaaaaaaa
5. https://youtu.be/gone0000000`;

async function pasteMany(page: Page, details: { silent?: number } = {}): Promise<{ archive: PretendedArchive; asked: string[] }> {
  await pretendToBeYouTube(page);
  const archive = new PretendedArchive(page);
  await archive.open();
  const asked: string[] = [];
  let silent = details.silent ?? 0;
  await page.route("**/api/v1/staff/links", (route) => {
    const { link } = route.request().postDataJSON() as { link: string };
    asked.push(link);
    if (link.includes("spotify")) {
      return route.fulfill({ json: { provider: "spotify", isPlayable: false, title: "Khúc ballad", similar: [] } });
    }
    if (link.includes("gone")) return route.fulfill({ status: 404, json: { code: "track_not_found" } });
    if ((silent -= 1) >= 0) return route.fulfill({ status: 502, json: { code: "provider_silent" } });
    const trackId = link.slice(-11);
    return route.fulfill({
      json: { provider: "youtube", isPlayable: true, trackId, title: `Bài ${trackId[0]}`, artist: "Một ca sĩ", similar: [] },
    });
  });
  await page.getByRole("tab", { name: "Soạn chương trình" }).click();
  await page.getByLabel("Tên đêm diễn").fill("Đêm dài");
  await page.getByLabel("Dán link bài hát").fill(MANY);
  await page.getByRole("button", { name: "Xem bài" }).click();
  return { archive, asked };
}

test("many links are pasted at once, and those that play are added together", async ({ page }) => {
  const { archive, asked } = await pasteMany(page);
  const rows = page.getByRole("list", { name: "Các link vừa dán" }).getByRole("listitem");
  await expect(rows).toHaveCount(5);
  const addAll = page.getByRole("button", { name: "Thêm 2 bài, 7:32" });
  await expect(addAll).toBeEnabled();
  expect(asked).toHaveLength(5);
  await expect(rows.nth(1)).toContainText("Nơi có bài này không cho cả phòng nghe chung");
  await expect(rows.nth(3)).toContainText("đã có trong danh sách");
  await expect(rows.nth(4)).toContainText("Không thấy bài này");
  await expect(rows.nth(4).getByRole("button", { name: "Hỏi lại" })).toHaveCount(0);
  await rows.nth(2).getByLabel("Người trình bày").fill("Ca sĩ thật");
  // It must not send the evening.
  await rows.nth(2).getByLabel("Người trình bày").press("Enter");
  await rows.nth(2).getByRole("button", { name: "Nghe thử", exact: false }).click();
  await expect(page.locator(".linkTrial iframe")).toHaveCount(1);
  expect(await hasNoSidewaysScroll(page)).toBe(true);
  expect(archive.bodies).toHaveLength(0);
  await addAll.click();
  // What could not be used stays, so that somebody can look for another link.
  await expect(rows).toHaveCount(3);
  await rows.first().getByRole("button", { name: "Bỏ", exact: false }).click();
  await expect(rows).toHaveCount(2);
  await page.getByRole("button", { name: "Lưu 2 bài, 7:32" }).click();
  await expect(page.getByText("Đã lưu.", { exact: false })).toBeVisible();
  expect(archive.bodies[0]).toMatchObject({
    songs: [
      { videoId: "aaaaaaaaaaa", title: "Bài a", artist: "Một ca sĩ", durationMilliseconds: 226_000 },
      { videoId: "bbbbbbbbbbb", title: "Bài b", artist: "Ca sĩ thật", durationMilliseconds: 226_000 },
    ],
  });
});

test("a link whose place did not answer is asked about once more", async ({ page }) => {
  await pasteMany(page, { silent: 1 });
  const first = page.getByRole("list", { name: "Các link vừa dán" }).getByRole("listitem").first();
  await expect(first).toContainText("đang không trả lời");
  await first.getByRole("button", { name: "Hỏi lại" }).click();
  await expect(first.getByLabel("Tên bài")).toHaveValue("Bài a");
  await expect(page.getByRole("button", { name: "Thêm 2 bài, 7:32" })).toBeEnabled();
});
