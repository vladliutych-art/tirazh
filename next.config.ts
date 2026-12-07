import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  // MTProto-клиент Telegram и ffmpeg (бинарный файл) не собираем бандлером.
  serverExternalPackages: ["telegram", "ffmpeg-static"],
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
