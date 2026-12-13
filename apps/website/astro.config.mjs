import { defineConfig } from "astro/config";

export default defineConfig({
  vite: {
    resolve: { alias: { astryx: new URL("../../dist/index.js", import.meta.url).pathname } },
  },
  devToolbar: {
    enabled: false,
  },
  site: "https://astryx.local",
});
