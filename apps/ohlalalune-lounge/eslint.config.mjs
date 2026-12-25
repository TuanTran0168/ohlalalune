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
          ...(name === "live" || name === "components"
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
    files: ["src/{drawing,room,sceneries,seasons,stagings,performers}/**/*.ts"],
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
    "drawing",
    ["room", "sceneries", "seasons", "stagings", "performers", "playback", "live", "api", "components", "text"],
    "Drawing knows nothing about the lounge.",
  ),
  layer("sceneries", ["playback", "live", "api", "components"], "A scenery only draws."),
  layer("seasons", ["playback", "live", "api", "components"], "A season only draws."),
  layer("performers", ["playback", "live", "api", "components"], "A performer only draws."),
  layer("playback", ["components", "sceneries", "seasons", "api"], "Playback does not depend on the page."),
  layer("live", ["components", "room", "sceneries", "seasons", "playback"], "The connection does not know how the room looks."),
  layer("room", ["components", "api"], "The room does not depend on the page."),
);
