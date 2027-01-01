import { expect, type Page, test } from "@playwright/test";

const recording = (recordingId: string, title: string) => ({
  recordingId,
  title,
  artist: "An",
  status: "ready",
  sizeBytes: 1_000,
  canRetry: false,
  isInUse: true,
  createdAtMilliseconds: 0,
  kind: "audio",
  durationMilliseconds: 240_000,
});

interface RoomDraft {
  title: string;
  songs: object[];
}

const HOUR = 3_600_000;

const described = (room: RoomDraft) => ({ title: room.title, songCount: room.songs.length, room });

const QUEUED = {
  requestId: "request-1",
  title: "Mưa trên phố",
  artist: "Kênh của nghệ sĩ",
  startsAtMilliseconds: Date.now() + 120_000,
  endsAtMilliseconds: Date.now() + 360_000,
  isMine: false,
};

/** The Director, as far as the music rooms go. */
class PretendedRooms {
  readonly bodies: unknown[] = [];
  rooms: { showId: string; revision: number; room?: RoomDraft; [detail: string]: unknown }[] = [];
  /** Somebody else is faster than the next change. */
  isLate = false;
  offersCompany = true;

  constructor(private readonly page: Page) {}

  async open(): Promise<void> {
    await this.page.route("**/api/v1/staff/**", async (route) => {
      const request = route.request();
      const path = new URL(request.url()).pathname.replace("/api/v1/staff", "");
      const [status, json] = this.answer(`${request.method()} ${path}`, request.postDataJSON());
      return route.fulfill(json ? { status, json } : { status });
    });
    await this.page.goto("/admin");
    await this.page.getByRole("tab", { name: "Phòng 24/7" }).click();
  }

  private answer(route: string, body: object): [number, object?] {
    const [open] = this.rooms;
    if (route === "GET /session") {
      return [200, { username: "lan", role: "manager", permissions: ["view_house", "schedule_shows", "cancel_shows"] }];
    }
    if (route === "GET /recordings") {
      const recordings = [
        recording("song-1", "Khúc hát của An"),
        recording("song-2", "Mưa đầu mùa"),
        recording("song-3", "Đèn khuya"),
      ];
      return [200, { recordings, usedBytes: 0, limitBytes: 1, maximumBytes: 1 }];
    }
    if (route === "GET /rooms") return [200, { rooms: this.rooms, offersCompany: this.offersCompany }];
    if (route === "POST /rooms") {
      this.bodies.push(body);
      this.rooms = [
        {
          showId: "room-1",
          revision: 1,
          roundMilliseconds: 6 * HOUR,
          currentSongTitle: "Đèn khuya",
          companySeats: 0,
          takesGuestSongs: true,
          takesLinks: true,
          queue: [QUEUED],
          ...described(body as RoomDraft),
        },
      ];
      return [201, { showId: "room-1" }];
    }
    if (route === "PUT /rooms/room-1" && open) {
      this.bodies.push(body);
      if (this.isLate) return [409, { code: "changed_elsewhere" }];
      Object.assign(open, { revision: open.revision + 1, ...described((body as { room: RoomDraft }).room) });
      return [204];
    }
    if (route === "PUT /rooms/room-1/company" && open) {
      this.bodies.push(body);
      open.companySeats = (body as { seats: number }).seats;
      return [204];
    }
    if (route === "PUT /rooms/room-1/guest-song-switches" && open) {
      this.bodies.push(body);
      Object.assign(open, body);
      return [204];
    }
    if (route === "DELETE /rooms/room-1/guest-songs/request-1" && open) open.queue = [];
    if (route === "POST /shows/room-1/cancellation") this.rooms = [];
    return route.startsWith("GET /") ? [200, { shows: [], programmes: [] }] : [204];
  }
}

test("a music room is opened, changed and closed", async ({ page }, info) => {
  const backend = new PretendedRooms(page);
  await backend.open();
  await expect(page.getByText("Chưa có phòng nào.", { exact: false })).toBeVisible();
  await page.getByLabel("Tên phòng").fill("Jazz khuya");
  await page.getByLabel("Thêm bài").selectOption("moon_bolero");
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page.getByRole("button", { name: "Thêm 3 bản thu chưa có trong phòng" }).click();
  await expect(page.getByRole("heading", { name: "4 bài, 13:30" })).toBeVisible();
  // What is in the room already cannot be chosen again.
  await expect(page.getByLabel("Thêm bài").locator("option:not([disabled])")).toHaveText([
    "Điệu valse ngày mưa",
    "Khúc ballad khuya",
    "Khúc slow rock đồi thông",
    "Điệu bossa dưới hiên",
    "Điệu swing dưới hầm",
    "Greensleeves",
    "Auld Lang Syne",
    "Amazing Grace",
    "Aura Lea",
    "When the Saints Go Marching In",
  ]);
  await page.screenshot({ path: `test-results/rooms-${info.project.name}.png`, fullPage: true });
  await page.getByRole("button", { name: "Mở phòng" }).click();

  const slip = page.getByRole("article", { name: "Jazz khuya" });
  await expect(slip).toContainText("Đang phát: Đèn khuya");
  await expect(slip).toContainText("4 bài, thứ tự lặp lại sau 6 giờ");
  expect(backend.bodies[0]).toEqual({
    title: "Jazz khuya",
    sceneryKeys: ["jazz_cellar"],
    songs: [
      {
        arrangementKey: "moon_bolero",
        title: "Điệu bolero dưới trăng",
        artist: "Ban nhạc nhà",
        genreKey: "bolero",
        mood: "warm",
      },
      { recordingId: "song-1", mood: "warm" },
      { recordingId: "song-2", mood: "warm" },
      { recordingId: "song-3", mood: "warm" },
    ],
  });

  await slip.getByRole("button", { name: "Đổi bài" }).click();
  await expect(page.getByRole("heading", { name: "Đổi bài trong phòng" })).toBeVisible();
  await page.getByRole("button", { name: "Bỏ “Điệu bolero dưới trăng”" }).click();
  backend.isLate = true;
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Có người vừa đổi phòng này.", { exact: false })).toBeVisible();
  backend.isLate = false;
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(slip).toContainText("3 bài");
  expect(backend.bodies.at(-1)).toMatchObject({ revision: 1, room: { title: "Jazz khuya", songs: [{}, {}, {}] } });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await slip.getByRole("button", { name: "Đóng phòng" }).click();
  await slip.getByRole("button", { name: "Bấm lần nữa", exact: false }).click({ delay: 600 });
  await expect(slip).toHaveCount(0);
});

test("the staff decide what guests may ask for, and take a song out", async ({ page }, info) => {
  const backend = new PretendedRooms(page);
  await backend.open();
  await page.getByLabel("Tên phòng").fill("Jazz khuya");
  await page.getByLabel("Thêm bài").selectOption("moon_bolero");
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page.getByRole("button", { name: "Mở phòng" }).click();
  const slip = page.getByRole("article", { name: "Jazz khuya" });
  await expect(slip.getByRole("region", { name: "Khách đang xin" })).toContainText("Mưa trên phố");
  await page.screenshot({ path: `test-results/room-requests-${info.project.name}.png`, fullPage: true });
  await slip.getByLabel("Nhận cả link khách dán").click();
  await expect(slip.getByLabel("Nhận cả link khách dán")).not.toBeChecked();
  expect(backend.bodies.at(-1)).toEqual({ takesGuestSongs: true, takesLinks: false });
  await slip.getByLabel("Nhận khách xin bài").click();
  await expect(slip.getByLabel("Nhận cả link khách dán")).toHaveCount(0);
  await slip.getByRole("button", { name: "Bỏ", exact: true }).click();
  await slip.getByRole("button", { name: "Bấm lần nữa để bỏ" }).click({ delay: 600 });
  await expect(slip.getByRole("region", { name: "Khách đang xin" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the music of a room follows the hour", async ({ page }, info) => {
  const backend = new PretendedRooms(page);
  await backend.open();
  await page.getByLabel("Tên phòng").fill("Phòng theo giờ");
  await page.getByRole("switch", { name: "Nhạc theo giờ" }).check();
  const parts = page.locator(".dayParts > li");
  await expect(parts).toHaveCount(4);
  // The places belong to the parts now.
  await expect(page.getByText("Khung cảnh, đổi sau mỗi vòng")).toHaveCount(0);
  for (const tune of ["moon_bolero", "cellar_swing"]) {
    await page.getByLabel("Thêm bài").selectOption(tune);
    await page.getByRole("button", { name: "Thêm", exact: true }).click();
  }
  const open = page.getByRole("button", { name: "Mở phòng" });
  await expect(parts.nth(0)).toContainText("Phòng chưa có bài nào thuộc dòng nhạc này");
  await expect(open).toBeDisabled();
  await page.getByRole("button", { name: "Bỏ buổi “Sáng nhẹ nhàng”" }).click();
  await page.getByRole("button", { name: "Bỏ buổi “Chiều thong thả”" }).click();
  await expect(open).toBeEnabled();

  await parts.nth(0).getByLabel("Từ (giờ Việt Nam)").fill("22:30");
  await expect(parts.nth(0)).toContainText("Mỗi buổi cần dài ít nhất một giờ.");
  await expect(open).toBeDisabled();
  await parts.nth(0).getByLabel("Từ (giờ Việt Nam)").fill("17:30");
  await parts.nth(1).getByLabel("Slow rock").check();
  await parts.nth(1).getByLabel("Khung cảnh").selectOption("neon_club");
  await page.screenshot({ path: `test-results/by-hour-${info.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await open.click();
  await expect(page.getByRole("article", { name: "Phòng theo giờ" })).toBeVisible();
  expect(backend.bodies[0]).toMatchObject({
    isByHour: true,
    dayParts: [
      { startsAtMinute: 1_050, theme: "Tối tình ca", genreKeys: ["ballad", "bolero"], sceneryKey: "moon_ring_rooftop" },
      { startsAtMinute: 1_380, theme: "Khuya jazz", genreKeys: ["jazz", "slow_rock"], sceneryKey: "neon_club" },
    ],
  });

  // What was written comes back, also after the switch was off for a while.
  await page.getByRole("article", { name: "Phòng theo giờ" }).getByRole("button", { name: "Đổi bài" }).click();
  await page.getByRole("switch", { name: "Nhạc theo giờ" }).uncheck();
  await expect(parts).toHaveCount(0);
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect.poll(() => backend.bodies.length).toBe(2);
  const saved = (backend.bodies[1] as { room: { isByHour?: boolean; dayParts: object[] } }).room;
  expect([saved.isByHour, saved.dayParts.length]).toEqual([undefined, 2]);
});

test("the stage of a room is dressed while looking at it", async ({ page }, info) => {
  const backend = new PretendedRooms(page);
  await backend.open();
  await page.getByLabel("Tên phòng").fill("Phòng mưa");
  const stage = page.getByRole("region", { name: "Dàn dựng sân khấu" });
  const picture = () => stage.locator("canvas").evaluate((canvas: HTMLCanvasElement) => canvas.toDataURL());
  // It cannot rain in a cellar.
  await expect(stage.getByLabel("Thời tiết").locator("option")).toHaveText(["Để nhà chọn", "Quang đãng", "Khói sân khấu"]);
  await page.getByRole("checkbox", { name: "Sân thượng vầng trăng" }).check();
  await stage.scrollIntoViewIfNeeded();
  const usual = await picture();
  await stage.getByLabel("Ban nhạc").selectOption("piano_solo");
  await expect.poll(picture).not.toBe(usual);
  await stage.getByLabel("Trang phục ca sĩ nữ").selectOption("emerald_gown");
  await stage.getByLabel("Hoa khách tặng").selectOption("lavender");
  await stage.getByLabel("Hoa khách tặng").selectOption("");
  await stage.getByLabel("Thời tiết").selectOption("rain");
  await expect(stage).toContainText("Chỗ này không có bầu trời");
  await stage.getByLabel("Xem ở khung cảnh").selectOption("moon_ring_rooftop");
  await expect(stage).not.toContainText("Chỗ này không có bầu trời");

  await page.getByLabel("Thêm bài").selectOption("late_ballad");
  await page.getByRole("button", { name: "Thêm", exact: true }).click();
  await page.getByText("Dòng nhạc, ánh sáng, ca sĩ, lời dẫn").click();
  await page.getByLabel("Nhịp").selectOption("slower");
  await page.getByLabel("Độ dài").selectOption("180000");
  await expect(page.getByRole("heading", { name: "1 bài, 3:00" })).toBeVisible();
  await page.screenshot({ path: `test-results/stage-look-${info.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole("button", { name: "Mở phòng" }).click();
  await expect(page.getByRole("article", { name: "Phòng mưa" })).toBeVisible();
  const look = { bandKey: "piano_solo", costumeKey: "emerald_gown", weatherKind: "rain" };
  expect(backend.bodies[0]).toMatchObject({ look, songs: [{ tempo: "slower", durationMilliseconds: 180_000 }] });

  // It comes back when the room is changed.
  await page.getByRole("article", { name: "Phòng mưa" }).getByRole("button", { name: "Đổi bài" }).click();
  await expect(stage.getByLabel("Ban nhạc")).toHaveValue("piano_solo");
  await expect(page.getByRole("heading", { name: "1 bài, 3:00" })).toBeVisible();
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect.poll(() => backend.bodies.length).toBe(2);
  expect(backend.bodies[1]).toMatchObject({ room: { look, songs: [{ tempo: "slower", durationMilliseconds: 180_000 }] } });
});

test("simulated guests are invited into a room and sent home", async ({ page }, info) => {
  const backend = new PretendedRooms(page);
  const fromFile = { title: "Hầm nhạc jazz", songCount: 4 };
  backend.rooms = [{ showId: "room-1", revision: 1, roundMilliseconds: 6 * HOUR, companySeats: 0, queue: [], ...fromFile }];
  await backend.open();
  const slip = page.getByRole("article", { name: "Hầm nhạc jazz" });
  await expect(slip).toContainText("4 bài");
  // The songs of a room from a file are changed in the file.
  await expect(slip.getByRole("button", { name: "Đổi bài" })).toHaveCount(0);
  const seats = slip.getByLabel("Khách giả lập");
  await expect(seats).toHaveValue("0");
  await seats.selectOption("Cho đủ 20 người");
  await expect(seats).toHaveValue("20");
  await expect(seats).toBeEnabled();
  expect(backend.bodies).toEqual([{ seats: 20 }]);
  await page.screenshot({ path: `test-results/company-${info.project.name}.png`, fullPage: true });
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await seats.selectOption("Không có");
  await expect(seats).toHaveValue("0");

  // A house that cannot host them does not offer them.
  backend.offersCompany = false;
  await expect(seats).toHaveCount(0, { timeout: 10_000 });
});
