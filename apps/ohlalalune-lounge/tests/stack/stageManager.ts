import { execFileSync } from "node:child_process";
import { resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "../../../..");
const COMPOSE = ["compose", "--env-file", ".env.local", "-f", "docker-compose-local.yaml", "exec", "-T", "director-1"];

/** Runs a command of the stage manager inside the running stack. */
export const stageManager = (...parameters: string[]): string =>
  execFileSync("docker", [...COMPOSE, "go", "run", "./cmd/stage-manager", ...parameters], { cwd: ROOT, encoding: "utf8" });
