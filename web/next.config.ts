import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // keep the dev badge away from the floating GitHub button in the bottom-left corner
  devIndicators: { position: "bottom-right" },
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
