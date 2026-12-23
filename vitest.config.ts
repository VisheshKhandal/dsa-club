import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: { server: { deps: { inline: ["next-auth"] } }, exclude: ["**/node_modules/**", "**/.next/**", "**/.notebooks/**"] },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "next/server": path.resolve(__dirname, "node_modules/next/server.js"),
    },
  },
});
