// What the rehearsals need to talk to the local stack and to break it.

import { execFile } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const ADDRESS = process.env.LOUNGE_ADDRESS ?? "http://localhost:42300";

const run = promisify(execFile);
export const sleep = (milliseconds) => new Promise((done) => setTimeout(done, milliseconds));
export const compose = (...parameters) =>
  run("docker", ["compose", "--env-file", ".env.local", "-f", "docker-compose-local.yaml", ...parameters], { cwd: ROOT });
export const stageManager = (...parameters) =>
  compose("exec", "-T", "director-1", "go", "run", "./cmd/stage-manager", ...parameters);
/** Straight to Docker: Compose would also run the build and the preparation again. */
export const docker = (command, ...services) =>
  run("docker", [command, ...services.map((service) => `ohlalalune-local-${service}-1`)]);

const problems = [];
export function check(isTrue, text) {
  const seconds = Math.round(performance.now() / 1_000).toString().padStart(3);
  console.log(`${isTrue ? "ok  " : "FAIL"} ${seconds} s  ${text}`);
  if (!isTrue) problems.push(text);
}

/** Ends the process, with an error when a check failed. */
export function finish() {
  console.log(problems.length === 0 ? "\nThe rehearsal went well." : `\n${problems.length} checks failed.`);
  process.exit(problems.length === 0 ? 0 : 1);
}

export async function callApi(method, path, { body, cookie } = {}) {
  const headers = { "Content-Type": "application/json", Origin: ADDRESS, ...(cookie && { Cookie: cookie }) };
  const response = await fetch(ADDRESS + path, { method, headers, body: body && JSON.stringify(body) });
  const text = await response.text();
  if (!response.ok) {
    const problem = new Error(`${method} ${path}: ${response.status} ${text}`);
    problem.status = response.status;
    throw problem;
  }
  return { data: text ? JSON.parse(text) : undefined, cookie: response.headers.get("set-cookie")?.split(";")[0] };
}

/** A new account for every rehearsal. Its password is never printed. */
export async function signIn() {
  const username = `rehearsal-${Date.now()}`;
  const { stdout } = await stageManager("create-staff", "--username", username, "--role", "manager");
  const password = stdout.match(/^password\s+(\S+)$/m)[1];
  const { cookie } = await callApi("POST", "/api/v1/staff/session", { body: { username, password } });
  return cookie;
}

export async function waitFor(condition, within) {
  const deadline = Date.now() + within;
  while (Date.now() < deadline) {
    if (await condition()) return true;
    await sleep(100);
  }
  return false;
}
