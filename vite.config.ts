import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";

function resolveBase(command: string) {
  if (command !== "build") {
    return "/";
  }

  const repository = (
    globalThis as {
      process?: {
        env?: Record<string, string | undefined>;
      };
    }
  ).process?.env?.GITHUB_REPOSITORY?.split("/")[1];
  if (!repository || repository.slice(-10) === ".github.io") {
    return "/";
  }

  return `/${repository}/`;
}

export default defineConfig(({ command }) => ({
  plugins: [react(), tailwindcss()],
  base: resolveBase(command),
}));
