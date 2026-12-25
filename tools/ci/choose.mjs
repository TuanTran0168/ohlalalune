// Tells GitHub Actions which jobs to run, as outputs of its step.
import { execFileSync } from "node:child_process";
import { appendFileSync } from "node:fs";

import { EVERYTHING, NOTHING, partsFor } from "./parts.mjs";

const { GITHUB_BASE_REF: base, GITHUB_EVENT_NAME: event, GITHUB_OUTPUT: output, PUSHED_AFTER: pushedAfter } = process.env;
const LONGEST_COMMAND_MILLISECONDS = 60_000;
const NO_COMMIT = /^0*$/;

const run = (program, ...words) => execFileSync(program, words, { encoding: "utf8", timeout: LONGEST_COMMAND_MILLISECONDS }).trim();
const succeeds = (...words) => {
  try {
    run(...words);
    return true;
  } catch {
    return false;
  }
};

/** A merge that changed nothing: the pull request was up to date, and its checks passed on these very files. */
function wasCheckedAsPullRequest() {
  if (!succeeds("git", "diff", "--quiet", "HEAD^2", "HEAD")) return false;
  const commit = run("git", "rev-parse", "HEAD^2");
  const runs = JSON.parse(run("gh", "run", "list", "--workflow", "ci.yml", "--commit", commit, "--event", "pull_request", "--status", "success", "--json", "databaseId"));
  return runs.length > 0;
}

function choose() {
  // What goes to main may go to a server next, so nothing is left out.
  if (event === "pull_request") return base === "main" ? EVERYTHING : changedSince("HEAD^1");
  if (event !== "push" || NO_COMMIT.test(pushedAfter ?? "")) return EVERYTHING;
  return wasCheckedAsPullRequest() ? NOTHING : changedSince(pushedAfter);
}

const changedSince = (commit) => partsFor(run("git", "diff", "--name-only", commit, "HEAD").split("\n"));

const { parts, images } = choose();
console.log({ parts, images });
if (output) appendFileSync(output, `parts=${JSON.stringify(parts)}\nimages=${JSON.stringify(images)}\n`);
