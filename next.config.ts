import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    staleTimes: {
      dynamic: 300,
      static: 300,
    },
  },
  async headers() {
    const assetCache = [
      {
        key: "Cache-Control",
        value: "public, max-age=86400, stale-while-revalidate=604800",
      },
    ];
    return [
      { source: "/manifest.webmanifest", headers: assetCache },
      {
        source: "/sw.js",
        headers: [
          {
            key: "Cache-Control",
            value: "no-cache, no-store, must-revalidate",
          },
        ],
      },
      { source: "/icon", headers: assetCache },
      { source: "/icon-192x192.png", headers: assetCache },
      { source: "/icon-512x512.png", headers: assetCache },
      { source: "/favicon.ico", headers: assetCache },
    ];
  },
};

export default nextConfig;
