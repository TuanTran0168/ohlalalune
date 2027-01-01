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

interface Compiler {
  hooks: { compilation: { tap(name: string, listener: (compilation: Compilation) => void): void } };
}
interface Compilation {
  chunkGraph: { getModuleId(module: unknown): unknown; setModuleId(module: unknown, id: string): void };
  hooks: { optimizeModuleIds: { tap(name: string, listener: (modules: Iterable<unknown>) => void): void } };
}

/**
 * Next 15 leaves a page out of its manifest when webpack happens to give it the number
 * 0, and then the build fails with "Could not find the module". Any change of the files
 * can bring that about, so nothing is called 0.
 */
const nobodyIsNumberZero = {
  apply(compiler: Compiler): void {
    const name = "NobodyIsNumberZero";
    compiler.hooks.compilation.tap(name, (compilation) =>
      compilation.hooks.optimizeModuleIds.tap(name, (modules) => {
        const { chunkGraph } = compilation; // it does not exist any earlier
        for (const module of modules) if (chunkGraph.getModuleId(module) === 0) chunkGraph.setModuleId(module, "zero");
      }),
    );
  },
};

const configuration: NextConfig = {
  webpack(settings: { plugins: unknown[] }, { isServer }) {
    if (!isServer) settings.plugins.push(nobodyIsNumberZero);
    return settings;
  },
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
