// Fills shows of the local stack with guests and writes what they noticed.
//   node tools/load-test/measure.mjs              5,000 guests in one room, latest-report.md
//   node tools/load-test/measure.mjs --rooms 10   the same crowd in ten rooms at once, with
//                                                 guests who change rooms, parallel-rooms-report.md
//
// The guests run on the same machine as the services, so they compete for the
// processor. The numbers are a lower bound, not the limit of the design.

import { execFile, spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { cpus, platform, totalmem } from "node:os";
import { dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { parseArgs, promisify } from "node:util";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "../..");
const { values: chosen } = parseArgs({
  options: { guests: { type: "string", default: "5000" }, rooms: { type: "string", default: "1" }, wanderers: { type: "string" } },
});
const GUESTS = Number(chosen.guests);
const ROOMS = Number(chosen.rooms);
// One guest in ten holds tickets for every room and keeps changing.
const WANDERERS = Number(chosen.wanderers ?? (ROOMS > 1 ? GUESTS / 10 : 0));
const REPORT = ROOMS > 1 ? "parallel-rooms-report.md" : "latest-report.md";
const STARTS_IN = "24s"; // the last guests arrive just before the show
const SKIP_AFTER = 14_000;
const REALTIME = ["ohlalalune-local-realtime-1-1", "ohlalalune-local-realtime-2-1"];
const WATCHED = [...REALTIME, "ohlalalune-local-director-1-1", "ohlalalune-local-director-2-1", "ohlalalune-local-proxy-1", "ohlalalune-local-kafka-1", "ohlalalune-local-redis-1"];

const TARGETS = {
  gestureP95: 600,
  changeP99: 2_000,
  return: 30_000,
  entranceP99: 1_000,
};

const run = promisify(execFile);
const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
const compose = (...parameters) =>
  run("docker", ["compose", "--env-file", ".env.local", "-f", "docker-compose-local.yaml", ...parameters], { cwd: ROOT });
const stageManager = (...parameters) => compose("exec", "-T", "director-1", "go", "run", "./cmd/stage-manager", ...parameters);

const UNITS = { B: 1, KiB: 1024, MiB: 1024 ** 2, GiB: 1024 ** 3 };
async function readUsage() {
  const { stdout } = await run("docker", ["stats", "--no-stream", "--format", "{{.Name}} {{.CPUPerc}} {{.MemUsage}}", ...WATCHED]);
  return Object.fromEntries(
    stdout
      .trim()
      .split("\n")
      .map((line) => {
        const [name, processor, memory] = line.split(" ");
        const [, amount, unit] = /^([\d.]+)(\w+)$/.exec(memory);
        return [name, { processor: Number.parseFloat(processor), memory: Number(amount) * UNITS[unit] }];
      }),
  );
}

async function whenChanged(showId, revision) {
  const query = `SELECT (extract(epoch FROM created_at) * 1000)::bigint FROM show_events WHERE show_id = '${showId}' AND revision = ${revision}`;
  const { stdout } = await compose("exec", "-T", "postgres", "sh", "-c", `psql -At -U $POSTGRES_USER -d $POSTGRES_DB -c "${query}"`);
  return Number(stdout.trim());
}

function startCrowd(showIds, onReport) {
  const parameters = ["run", "--rm", "--network", "ohlalalune-local_default", "--ulimit", "nofile=65536", "-e", "GOFLAGS=-buildvcs=false"];
  const volumes = [`${ROOT}:/workspace:ro`, "ohlalalune-local_admission-keys:/keys:ro", "ohlalalune-local_go-modules:/go/pkg/mod", "ohlalalune-local_go-build:/root/.cache/go-build"];
  for (const volume of volumes) parameters.push("-v", volume);
  const command = "go build -o /tmp/load-test . && exec /tmp/load-test \"$@\"";
  parameters.push("-w", "/workspace/tools/load-test", "golang:1.26-alpine", "sh", "-c", command, "load-test");
  const crowd = spawn("docker", [...parameters, "-shows", showIds.join(","), "-guests", String(GUESTS), "-wanderers", String(WANDERERS)], { stdio: ["ignore", "pipe", "inherit"] });
  createInterface({ input: crowd.stdout }).on("line", (line) => onReport(JSON.parse(line)));
  return new Promise((done) => crowd.on("exit", done));
}

const { stdout: imported } = await stageManager("import-programme", "--starts-in", STARTS_IN, ...Array(ROOMS).fill("/workspace/tools/load-test/crowd.yaml"));
const showIds = imported.trim().split("\n").map((line) => line.split(" ")[0]);
const before = await readUsage();
const phases = {};
const peak = {};
const finished = startCrowd(showIds, (report) => {
  phases[report.phase] = report;
  console.log(JSON.stringify(report));
});
let isOver = false;
void finished.then(() => (isOver = true));

async function watchUsage() {
  while (!isOver) {
    const usage = await readUsage();
    for (const [name, { memory, processor }] of Object.entries(usage)) {
      peak[name] = { memory: Math.max(peak[name]?.memory ?? 0, memory), processor: Math.max(peak[name]?.processor ?? 0, processor) };
    }
  }
}
// The rest of the rooms must not notice. Each change starts a compiler, so there are few.
const CHANGED_ROOMS = 5;
const isChangedRoom = (room) => room % Math.ceil(ROOMS / CHANGED_ROOMS) === 0;
async function changeProgramme(showId) {
  // Refused in the last seconds of a segment, so it may take a second try.
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const isChanged = await stageManager("skip-segment", "--show", showId).then(() => true, () => false);
    if (isChanged) return;
    await sleep(1_000);
  }
}
async function changeProgrammes() {
  while (!phases.arrived && !isOver) await sleep(100);
  await sleep(SKIP_AFTER);
  await Promise.all(showIds.filter((_, room) => isChangedRoom(room)).map(changeProgramme));
}
await Promise.all([watchUsage(), changeProgrammes(), finished]);
if (!phases.returned) throw new Error("the crowd did not finish");

const { arrived, held, returned } = phases;
const rooms = await Promise.all(
  held.rooms.map(async (room, number) => {
    const isChanged = isChangedRoom(number);
    const change = room.revisions["2"];
    const changedAt = isChanged && change ? await whenChanged(room.showId, 2) : undefined;
    return { ...room, isChanged, change: change && changedAt ? { ...change, p50: change.p50 - changedAt, p99: change.p99 - changedAt } : undefined, hasHeardOfOthers: !isChanged && Boolean(change) };
  }),
);
const worst = (value) => Math.max(...rooms.map(value));
const total = (value) => rooms.reduce((sum, room) => sum + value(room), 0);
const changed = rooms.filter((room) => room.isChanged);
// Wanderers may be on their way between two rooms, so only those who stay are counted on.
const seated = (number) => Math.floor(GUESTS / ROOMS) + (number < GUESTS % ROOMS ? 1 : 0);
const everybodyHeard = rooms.every((room, number) => !room.isChanged || (room.change?.count ?? 0) >= seated(number));
const slowestChange = Math.max(...changed.map((room) => room.change?.p99 ?? Infinity));
const megabytes = (bytes) => (bytes / UNITS.MiB).toFixed(0);
const perGuest = REALTIME.reduce((sum, name) => sum + peak[name].memory - before[name].memory, 0) / (GUESTS + WANDERERS) / UNITS.KiB;
const verdict = (isMet) => (isMet ? "đạt" : "**không đạt**");

const report = `# Báo cáo thử tải

Tạo bởi \`node tools/load-test/measure.mjs${ROOMS > 1 ? ` --rooms ${ROOMS}` : ""}\` lúc ${new Date().toISOString()}.

Máy: ${cpus()[0].model.trim()}, ${cpus().length} luồng, ${(totalmem() / UNITS.GiB).toFixed(0)} GB RAM, ${platform()}, Docker Desktop.
**Máy tạo khách và hệ thống nằm chung một máy** nên hai bên giành CPU của nhau: đây là mức thấp nhất đạt được, chưa phải giới hạn thật.

Cách đo: ${GUESTS} khách vào ${ROOMS > 1 ? `${ROOMS} phòng đang diễn cùng lúc` : "một phòng"} trong 15 giây qua Caddy, hai bản Realtime.${WANDERERS > 0 ? ` Thêm ${WANDERERS} khách có vé của mọi phòng, cứ khoảng 4 giây lại đổi phòng một lần.` : ""} Một phần mười vỗ tay 4 lần mỗi giây, mỗi khu một người nhắn tin mỗi 5 giây, mọi người báo vị trí phát mỗi 5 giây. Sau đó cắt mọi kết nối cùng lúc.

| Bài đo | Mục tiêu | Kết quả | |
|---|---|---|---|
| Vào phòng | Không ai bị kẹt ngoài cửa | ${arrived.guests} khách trong ${(arrived.tookMilliseconds / 1000).toFixed(1)} giây, ${arrived.refusals} lần phải thử lại | ${verdict(arrived.isComplete)} |
| Giữ kết nối | Không rớt | Rớt ${total((room) => room.lost)} | ${verdict(total((room) => room.lost) === 0)} |${WANDERERS > 0 ? `\n| Từ gõ cửa tới lúc ở trong phòng | p99 ≤ ${TARGETS.entranceP99} ms | ${total((room) => room.entrance.count).toLocaleString("vi-VN")} lượt vào, p99 ${worst((room) => room.entrance.p99)} ms | ${verdict(worst((room) => room.entrance.p99) <= TARGETS.entranceP99)} |\n| Phòng này không lẫn sang phòng kia | Không tin nào lạc, chỉ phòng được đổi bài mới đổi | ${total((room) => room.strays)} tin lạc | ${verdict(total((room) => room.strays) === 0 && !rooms.some((room) => room.hasHeardOfOthers))} |` : ""}
| Nâng ly tới lúc người khác thấy | p95 ≤ ${TARGETS.gestureP95} ms | p50 ${worst((room) => room.gesture.p50)}, p95 ${worst((room) => room.gesture.p95)}, p99 ${worst((room) => room.gesture.p99)} ms | ${verdict(worst((room) => room.gesture.p95) <= TARGETS.gestureP95)} |
| Bỏ qua bài tới lúc khách nhận | p99 ≤ ${TARGETS.changeP99} ms, đủ mọi khách | ${everybodyHeard ? `p99 ${slowestChange} ms, đủ khách ở ${changed.length} phòng được đổi` : "có phòng thiếu khách"} | ${verdict(everybodyHeard && slowestChange <= TARGETS.changeP99)} |
| Cue đổi đoạn tới trễ | (ghi lại) | p50 ${worst((room) => room.cueLateness.p50)}, p99 ${worst((room) => room.cueLateness.p99)} ms | |
| Chat qua Kafka tới lúc khách thấy | (ghi lại) | p50 ${worst((room) => room.chat.p50)}, p95 ${worst((room) => room.chat.p95)}, p99 ${worst((room) => room.chat.p99)} ms | |
| Tất cả rớt mạng rồi vào lại | ≤ ${TARGETS.return / 1000} giây | ${returned.guests} khách trong ${(returned.tookMilliseconds / 1000).toFixed(1)} giây | ${verdict(returned.isComplete && returned.tookMilliseconds <= TARGETS.return)} |

${ROOMS > 1 ? "Mỗi số trên là của phòng **chậm nhất**, không phải trung bình các phòng.\n\n" : ""}Realtime gửi ra khoảng ${held.messagesPerSecond.toLocaleString("vi-VN")} tin mỗi giây. Mỗi khách tốn thêm khoảng ${perGuest.toFixed(0)} KB RAM ở Realtime (lấy mức cao nhất, gồm cả lúc mọi người vào lại).

| Tiến trình | RAM trước | RAM cao nhất | CPU cao nhất (100% = một luồng) |
|---|---|---|---|
${WATCHED.map((name) => `| ${name.replace("ohlalalune-local-", "").replace(/-1$/, "")} | ${megabytes(before[name].memory)} MB | ${megabytes(peak[name].memory)} MB | ${peak[name].processor.toFixed(0)}% |`).join("\n")}
`;
await writeFile(resolve(HERE, REPORT), report);
console.log(report);
