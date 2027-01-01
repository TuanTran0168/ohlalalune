// Which jobs of CI a change needs. Most changes touch one part, and the answer
// should come early.

/** The tests of every service read the fixtures of the contracts. */
const GO_SERVICE = ["contracts/", "shared/go/"];

/** A job runs when a changed file begins or ends with one of these. */
export const PARTS = {
  contracts: ["contracts/"],
  shared: ["shared/", "infra/object-store/"],
  director: ["services/director-service/", ...GO_SERVICE, "programmes/", "tools/", "apps/ohlalalune-lounge/tests/stack/"],
  wallet: ["services/wallet-service/", ...GO_SERVICE],
  media: ["services/media-service/", ...GO_SERVICE],
  realtime: ["services/realtime-service/", "contracts/", "shared/rust/"],
  lounge: ["apps/ohlalalune-lounge/", "contracts/"],
  tools: ["tools/", "infra/", "docker-compose-local.yaml", ".env.local", ".env.production.example"],
};

/** Everything that goes into an image besides code, which the jobs above compile already. */
const IMAGE_INGREDIENTS = ["Dockerfile.prod", "go.mod", "go.sum", "Cargo.toml", "Cargo.lock", "package.json", "package-lock.json", "next.config.ts"];
const IMAGES = [
  "services/director-service",
  "services/wallet-service",
  "services/media-service",
  "services/realtime-service",
  "apps/ohlalalune-lounge",
];

/** These decide what is checked and how, so they are tried on everything. */
const RULES_OF_CI = [".github/", "tools/ci/", ".dockerignore"];

export const EVERYTHING = { parts: Object.keys(PARTS), images: IMAGES };
export const NOTHING = { parts: [], images: [] };

const matches = (file, place) => file.startsWith(place) || file.endsWith(place);

export function partsFor(files) {
  if (files.some((file) => RULES_OF_CI.some((place) => file.startsWith(place)))) return EVERYTHING;
  return {
    parts: Object.keys(PARTS).filter((part) => files.some((file) => PARTS[part].some((place) => matches(file, place)))),
    images: IMAGES.filter((image) => files.some((file) => file.startsWith(`${image}/`) && IMAGE_INGREDIENTS.some((name) => file.endsWith(`/${name}`)))),
  };
}
