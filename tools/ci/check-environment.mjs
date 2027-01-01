// The files with settings say of every value whether the stack needs it. This asks
// Compose whether that is true, so that the notes cannot grow old:
//   node tools/ci/check-environment.mjs
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

const ROOT = join(import.meta.dirname, "../..");
const STACKS = [
  { settings: ".env.local", compose: "docker-compose-local.yaml" },
  { settings: ".env.production.example", compose: "infra/production/docker-compose.yaml" },
];
const AT_ONCE = 6;
const TIME_LIMIT_MILLISECONDS = 60_000;
const run = promisify(execFile);

/** Every value with the last [required] or [optional] above it. */
function readSettings(text) {
  let need = null;
  return text.split(/\r?\n/).flatMap((line) => {
    if (line.startsWith("# ====")) need = null;
    need = /^# \[(required|optional)\]/.exec(line)?.[1] ?? need;
    const [, name] = /^([A-Z_]+)=/.exec(line) ?? [];
    return name ? [{ name, line, need }] : [];
  });
}

/** What Compose has to say about these settings. Nothing is good news. */
async function complaintOf(compose, file) {
  const parameters = ["compose", "--env-file", file, "-f", compose, "--profile", "*", "config", "--quiet"];
  // A value set in the shell would hide that it is missing in the file.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !names.has(name)));
  return run("docker", parameters, { cwd: ROOT, env, timeout: TIME_LIMIT_MILLISECONDS }).then(
    ({ stderr }) => stderr.trim(),
    (problem) => String(problem.stderr || problem.message).trim(),
  );
}

const names = new Set();
const problems = [];
const checks = [];
const folder = await mkdtemp(join(tmpdir(), "settings-"));
for (const { compose, settings } of STACKS) {
  const values = readSettings(await readFile(join(ROOT, settings), "utf8"));
  for (const { name, need } of values) {
    names.add(name);
    if (!need) problems.push(`${settings}: ${name} is neither [required] nor [optional]`);
  }
  const required = values.filter(({ need }) => need === "required");
  const ask = async (missing) => {
    const file = join(folder, `${settings}-without-${missing}`);
    const kept = required.filter(({ name }) => name !== missing);
    await writeFile(file, kept.map(({ line }) => line).join("\n"));
    return complaintOf(compose, file);
  };
  checks.push(async () => {
    const complaint = await ask("optional");
    if (complaint) problems.push(`${settings}: with nothing but what is [required]: ${complaint}`);
  });
  for (const { name } of required) {
    checks.push(async () => {
      const complaint = await ask(name);
      if (!complaint.includes(name)) problems.push(`${settings}: ${name} is [required], and nothing misses it`);
    });
  }
}

const waiting = [...checks];
await Promise.all(
  Array.from({ length: AT_ONCE }, async () => {
    for (let check = waiting.shift(); check; check = waiting.shift()) await check();
  }),
);
await rm(folder, { recursive: true });
for (const problem of problems) console.error(problem);
console.log(`${checks.length} checks, ${problems.length} problems`);
process.exitCode = problems.length ? 1 : 0;
