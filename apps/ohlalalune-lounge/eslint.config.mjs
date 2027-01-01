import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import typescript from "typescript-eslint";

/** `layer` may not know the folders in `forbidden`. */
const layer = (name, forbidden, message) => ({
  files: [`src/${name}/**/*.{ts,tsx}`],
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          { group: forbidden.map((folder) => `@/${folder}/**`).concat(forbidden.map((folder) => `@/${folder}`)), message },
          ...(name === "live" || name.startsWith("components")
            ? []
            : [{ group: ["react", "react-dom", "next/*"], message: "Only components and pages use React." }]),
        ],
      },
    ],
  },
});

export default typescript.config(
  { ignores: [".next/**", "node_modules/**", "next-env.d.ts", "playwright-report/**", "test-results/**"] },
  js.configs.recommended,
  ...typescript.configs.strict,
  reactHooks.configs.flat["recommended-latest"],
  {
    files: ["src/stage/**/*.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "Math",
          property: "random",
          message: "The whole room must see the same picture: use createRandom with a seed.",
        },
      ],
    },
  },
  {
    files: ["public/service-worker.js"],
    languageOptions: { globals: { self: "readonly", URL: "readonly" } },
  },
  layer(
    "stage/drawing",
    [
      "stage/room",
      "stage/sceneries",
      "stage/seasons",
      "stage/themes",
      "stage/performers",
      "playback",
      "live",
      "api",
      "components",
      "text",
    ],
    "Drawing knows nothing about the lounge.",
  ),
  layer("stage/sceneries", ["playback", "live", "api", "components"], "A scenery only draws."),
  layer("stage/seasons", ["playback", "live", "api", "components"], "A season only draws."),
  layer("stage/themes", ["playback", "live", "api", "components"], "A theme only draws."),
  layer("stage/performers", ["playback", "live", "api", "components"], "A performer only draws."),
  layer("stage/room", ["components", "api"], "The room does not depend on the page."),
  layer(
    "playback",
    ["components", "stage/sceneries", "stage/seasons", "stage/themes", "api"],
    "Playback does not depend on the page.",
  ),
  layer(
    "live",
    ["components", "stage/room", "stage/sceneries", "stage/seasons", "stage/themes", "playback"],
    "The connection does not know how the room looks.",
  ),
  layer(
    "components/common",
    ["home", "room", "ticket", "my", "admin"].map((page) => `components/${page}`),
    "What every page uses knows none of them.",
  ),
  {
    files: ["home", "my", "common", "ticket"].map((page) => `src/components/${page}/**/*.{ts,tsx}`),
    rules: {
      "@typescript-eslint/no-restricted-imports": [
        "error",
        {
          patterns: [
            {
              regex: "^@/(playback|stage)/(?!\\w+/names$)",
              allowTypeImports: true,
              message: "These pages can be pressed before anything is drawn: use withPictures.",
            },
          ],
        },
      ],
    },
  },
);
