import { resolve } from "node:path";
import type { NextConfig } from "next";

const isDevelopment = process.env.NODE_ENV === "development";

/** Those of contracts/music-providers.json whose players the lounge has: script and frame. */
const PLAYER_ORIGINS = "https://www.youtube.com https://w.soundcloud.com https://player.vimeo.com";

/** Only these players may be framed; everything else comes from this origin. */
const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' ${PLAYER_ORIGINS}${isDevelopment ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https://i.ytimg.com",
  "font-src 'self'",
  "media-src 'self' blob:",
  `frame-src ${PLAYER_ORIGINS}`,
  `connect-src 'self' ${process.env.VOICE_ORIGINS ?? "ws://localhost:42880 http://localhost:42880"}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");

const configuration: NextConfig = {
  output: "standalone",
  // Linting is a step of its own in CI.
  eslint: { ignoreDuringBuilds: true },
  outputFileTracingRoot: resolve(import.meta.dirname, "../.."),
  transpilePackages: ["@ohlalalune/contracts"],
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "Content-Security-Policy", value: CONTENT_SECURITY_POLICY },
          // YouTube refuses to play (error 153) when it cannot see who embeds it.
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Permissions-Policy", value: "camera=(), geolocation=(), microphone=(self)" },
        ],
      },
    ];
  },
};

export default configuration;
