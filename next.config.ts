import os from "node:os";
import type { NextConfig } from "next";

function getLocalDevOrigins() {
  const hosts = new Set(["localhost", "127.0.0.1"]);
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && entry.address) {
        hosts.add(entry.address);
      }
    }
  }
  return Array.from(hosts);
}

const nextConfig: NextConfig = {
  /* config options here */
  distDir: process.env.PLAYWRIGHT_DIST_DIR ?? '.next',
  allowedDevOrigins: getLocalDevOrigins(),
  cacheComponents: true,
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
