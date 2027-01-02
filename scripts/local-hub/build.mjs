import { mkdirSync } from "node:fs";
import { bundleHub } from "./bundle.mjs";

mkdirSync("dist/local-hub", { recursive: true });
await bundleHub("dist/local-hub/hub.cjs");
console.log("dist/local-hub/hub.cjs is ready. Start it with pnpm hub:start.");
