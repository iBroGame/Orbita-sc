import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import path from "node:path";
import fs from "node:fs";
import { createHash } from "node:crypto";

function orbitaServiceWorker(): Plugin {
  let outDir = "";
  return {
    name: "orbita-service-worker",
    apply: "build",
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = path.join(outDir, "sw.js");
      if (!fs.existsSync(swPath)) return;
      const template = fs.readFileSync(path.resolve(__dirname, "client/public/sw.js"), "utf8");
      const files: string[] = [];
      const walk = (dir: string) => {
        for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else if (entry.isFile()) files.push(path.relative(outDir, full).split(path.sep).join("/"));
        }
      };
      walk(outDir);
      files.sort();
      const hash = createHash("sha256").update(template);
      const precache = ["./"];
      for (const file of files) {
        if (file === "sw.js" || file.startsWith("splash/")) continue;
        // Browsers that run this app use WOFF2; older font formats remain a network fallback.
        if (file.endsWith(".woff")) continue;
        hash.update(file).update(fs.readFileSync(path.join(outDir, file)));
        if (file !== "index.html") precache.push("./" + file);
      }
      const version = "v2-" + hash.digest("hex").slice(0, 12);
      const placeholder = "/*__ORBITA_PRECACHE__*/";
      const output = template
        .split("\n")
        .map((line) => {
          if (line.startsWith("const PRECACHE =") && line.includes(placeholder)) {
            return "const PRECACHE = " + JSON.stringify(precache, null, 2) + ";";
          }
          return line;
        })
        .join("\n")
        .replace('"__ORBITA_VERSION__"', JSON.stringify(version));
      if (!output.includes(version) || output.includes(placeholder)) {
        throw new Error("Failed to generate Orbita service worker");
      }
      fs.writeFileSync(swPath, output);
    },
  };
}

export default defineConfig({
  base: "./",
  root: "client",
  plugins: [react(), orbitaServiceWorker()],
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "shared"),
      "@data": path.resolve(__dirname, "data"),
    },
  },
  build: {
    outDir: path.resolve(__dirname, "dist/client"),
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    port: 5173,
    proxy: {
      "/api": "http://127.0.0.1:8080",
    },
  },
});
