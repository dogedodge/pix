import { resolve } from "node:path";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import react from "@vitejs/plugin-react";

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      sourcemap: true,
      rollupOptions: {
        input: {
          index: resolve("src/main/index.ts"),
          "login-helper": resolve("src/main/login-helper.ts"),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    build: {
      sourcemap: true,
    },
  },
  renderer: {
    root: resolve("src/renderer"),
    plugins: [react()],
    server: {
      fs: { allow: [resolve("."), resolve("src")] },
    },
    resolve: {
      alias: {
        "@shared": resolve("src/shared"),
      },
    },
    build: {
      sourcemap: true,
      rollupOptions: {
        input: resolve("src/renderer/index.html"),
      },
    },
  },
});
