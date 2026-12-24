import path from "node:path";
import { createApp } from "./app.ts";

const port = Number(process.env.PORT ?? 8080);
const dataDir = process.env.DATA_DIR;
const app = createApp({
  cacheFile: dataDir ? path.join(dataDir, "orbita.sqlite") : undefined,
  uexBaseUrl: process.env.UEX_BASE_URL,
});

const invoked =
  process.argv[1]?.endsWith("index.ts") ||
  process.argv[1]?.endsWith("server.js") ||
  process.argv[1]?.endsWith("server.cjs");
if (invoked) {
  app.listen(port, () => {
    console.log(`Orbita listening on ${port}`);
  });
}
