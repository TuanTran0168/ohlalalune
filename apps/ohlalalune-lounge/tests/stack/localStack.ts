import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../../../..");
const COMPOSE = ["compose", "--env-file", ".env.local", "-f", "docker-compose-local.yaml", "exec", "-T"];
const LARGEST_OUTPUT_BYTES = 200 << 20;

const runInside = (service: string, ...command: string[]): Buffer =>
  execFileSync("docker", [...COMPOSE, service, ...command], {
    cwd: ROOT,
    maxBuffer: LARGEST_OUTPUT_BYTES,
    stdio: ["ignore", "pipe", "pipe"],
  });

/** Runs a command of the stage manager inside the running stack. */
export const stageManager = (...parameters: string[]): string =>
  runInside("director-1", "go", "run", "./cmd/stage-manager", ...parameters).toString();

export interface StaffAccount {
  username: string;
  password: string;
}

export function hireManager(): StaffAccount {
  const username = `manager-${randomUUID().slice(0, 12)}`;
  const answer = stageManager("create-staff", "--username", username, "--role", "manager");
  const password = /^password\s+(\S+)$/m.exec(answer)?.[1];
  if (!password) throw new Error("no account was created");
  return { username, password };
}

/** A video nobody owns: a test picture with noise, so that it takes several parts, and a quiet tone. */
export const filmVideo = (seconds: number): Buffer =>
  runInside(
    "media-1",
    ...["ffmpeg", "-loglevel", "error"],
    ...["-f", "lavfi", "-i", `testsrc2=size=1280x720:rate=30:duration=${seconds},noise=alls=60:allf=t`],
    ...["-f", "lavfi", "-i", `sine=frequency=330:duration=${seconds}`],
    ...["-c:v", "libx264", "-preset", "ultrafast", "-b:v", "14M", "-c:a", "aac", "-f", "matroska", "-"],
  );
