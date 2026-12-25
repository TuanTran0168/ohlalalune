import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { EVERYTHING, NOTHING, PARTS, partsFor } from "./parts.mjs";

test("documents need no job", () => assert.deepEqual(partsFor(["README.md", "agent-system/rules/coding-style.md"]), NOTHING));

test("a change of one service checks that service", () => {
  assert.deepEqual(partsFor(["services/wallet-service/internal/domain/ledger.go"]), { parts: ["wallet"], images: [] });
  assert.deepEqual(partsFor(["apps/ohlalalune-lounge/src/app/page.tsx"]), { parts: ["lounge"], images: [] });
});

test("a contract checks everybody who keeps it", () => {
  assert.deepEqual(partsFor(["contracts/openapi.yaml"]).parts, ["contracts", "director", "wallet", "media", "realtime", "lounge"]);
});

test("a new dependency builds the image again", () =>
  assert.deepEqual(partsFor(["services/media-service/go.sum"]), { parts: ["media"], images: ["services/media-service"] }));

test("a programme is checked by the Director", () => assert.deepEqual(partsFor(["programmes/quiet-room.yaml"]).parts, ["director"]));

test("a local compose file of a service is checked with the others", () =>
  assert.deepEqual(partsFor(["services/wallet-service/docker-compose-local.yaml"]).parts, ["wallet", "tools"]));

test("a change of CI itself tries everything", () => assert.deepEqual(partsFor([".github/workflows/ci.yml"]), EVERYTHING));

test("every place exists", () => {
  for (const place of Object.values(PARTS).flat()) assert.ok(existsSync(new URL(`../../${place}`, import.meta.url)), place);
});
