import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";

const contracts = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const readJson = (path: string) => JSON.parse(readFileSync(join(contracts, path), "utf8"));
const ajv = new Ajv2020({ strict: false });
for (const folder of ["common", "websocket", "kafka", "pulse"])
  for (const file of readdirSync(join(contracts, "schemas", folder))) ajv.addSchema(readJson(`schemas/${folder}/${file}`));

const schemaOf = (path: string) => {
  const validate = ajv.getSchema(`https://ohlalalune.local/contracts/${path}.schema.json`);
  assert.ok(validate, `schema ${path} is missing`);
  return validate;
};

for (const [fixture, schema] of [
  ["websocket/client-messages.v1", "websocket/client-message.v1"],
  ["websocket/server-messages.v1", "websocket/server-message.v1"],
] as const) {
  test(`${fixture} matches its schema and covers every message type`, () => {
    const messages = readJson(`fixtures/${fixture}.json`) as { type: string }[];
    const validate = schemaOf(schema);
    for (const message of messages) assert.ok(validate(message), `${message.type}: ${ajv.errorsText(validate.errors)}`);
    const declared = readJson(`schemas/${schema}.schema.json`).oneOf.map((variant: { properties: { type: { const: string } } }) => variant.properties.type.const);
    assert.deepEqual(new Set(messages.map((message) => message.type)), new Set(declared));
  });
}

test("the gesture catalogue and the schema name the same gestures", () => {
  const catalogue = readJson("gestures.json").gestures.map((gesture: { key: string }) => gesture.key);
  const pulse = readJson("schemas/common/room-pulse.schema.json");
  assert.deepEqual(catalogue, pulse.properties.gestures.propertyNames.enum);
});

test("the scenery catalogue and the schema name the same sceneries", () => {
  const catalogue = readJson("sceneries.json").sceneries.map((scenery: { key: string }) => scenery.key);
  assert.deepEqual(catalogue, readJson("schemas/common/timeline.schema.json").properties.sceneryKeys.items.enum);
});

test("the catalogue of singers and the schemas name the same singers", () => {
  const catalogue = readJson("singers.json").singers.map((singer: { key: string }) => singer.key);
  for (const properties of [
    readJson("schemas/common/performance.schema.json").properties,
    readJson("schemas/common/stage-cue.schema.json").$defs.segment.properties,
    readJson("schemas/common/timeline.schema.json").properties.segments.items.properties,
  ]) {
    assert.deepEqual(catalogue, properties.singerKey.enum);
  }
});

test("whatever one may wear for an evening may also be worn for one song", () => {
  const { enum: wardrobe } = readJson("schemas/common/scene.schema.json").properties.costumeKey;
  for (const properties of [
    readJson("schemas/common/performance.schema.json").properties,
    readJson("schemas/common/stage-cue.schema.json").$defs.segment.properties,
    readJson("schemas/common/timeline.schema.json").properties.segments.items.properties,
  ]) {
    assert.deepEqual(wardrobe, properties.costumeKey.enum);
  }
});

test("every provider with a player of its own is in the catalogue as playable", () => {
  const providers = readJson("music-providers.json").musicProviders as { key: string; isPlayable: boolean }[];
  const playable = providers.filter((provider) => provider.isPlayable).map((provider) => provider.key);
  const sources = readJson("schemas/common/performance.schema.json").properties.source.oneOf;
  const embedded = sources.find((source: { properties: { kind: { const: string } } }) => source.properties.kind.const === "embedded");
  assert.deepEqual(playable, ["youtube", ...embedded.properties.provider.enum]);
});

test("the catalogue of stage looks and the schema name the same choices", () => {
  const looks = readJson("stage-looks.json");
  const scene = readJson("schemas/common/scene.schema.json").properties;
  const schemas = { bands: scene.bandKey, costumes: scene.costumeKey, weathers: scene.weather.properties.kind, flowers: scene.flowerKey };
  for (const [choice, { enum: allowed }] of Object.entries(schemas)) {
    assert.deepEqual(new Set(looks[choice].map((look: { key: string }) => look.key)), new Set(allowed), choice);
  }
});
