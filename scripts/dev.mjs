import { spawn } from "node:child_process";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";

function readDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(process.cwd(), ".env");
  if (!fs.existsSync(envPath)) return "";
  const content = fs.readFileSync(envPath, "utf8");
  const match = content.match(/^DATABASE_URL\s*=\s*"?([^"\r\n]+)"?/m);
  return match ? match[1] : "";
}

function isPortOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host });
    socket.setTimeout(600);
    socket.on("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.on("timeout", () => {
      socket.destroy();
      resolve(false);
    });
    socket.on("error", () => {
      resolve(false);
    });
  });
}

async function waitForPort(port, timeoutMs = 20000) {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

async function main() {
  const dbUrl = readDatabaseUrl();
  const usesLocalPrismaDev =
    dbUrl.includes("127.0.0.1:51214") || dbUrl.includes("localhost:51214");

  let dbProc = null;

  if (usesLocalPrismaDev) {
    const alreadyOpen = await isPortOpen(51214);
    if (!alreadyOpen) {
      console.log("[dev] Starting local Prisma PostgreSQL server on port 51214...");
      const prismaBin = path.join(
        process.cwd(),
        "node_modules",
        "prisma",
        "build",
        "index.js"
      );
      dbProc = spawn(
        process.execPath,
        [prismaBin, "dev", "-n", "cafe_table", "-P", "51214", "-p", "51213"],
        { stdio: "inherit" }
      );

      const ready = await waitForPort(51214, 25000);
      if (!ready) {
        console.error("[dev] Prisma PostgreSQL did not become ready in time.");
      } else {
        console.log("[dev] Local PostgreSQL ready on 127.0.0.1:51214.");
      }
    } else {
      console.log("[dev] Local PostgreSQL already running on 127.0.0.1:51214.");
    }
  }

  const nextBin = path.join(
    process.cwd(),
    "node_modules",
    "next",
    "dist",
    "bin",
    "next"
  );
  const nextProc = spawn(
    process.execPath,
    [nextBin, "dev", ...process.argv.slice(2)],
    { stdio: "inherit" }
  );

  const shutdown = (signal) => {
    if (nextProc && !nextProc.killed) nextProc.kill(signal);
    if (dbProc && !dbProc.killed) dbProc.kill(signal);
  };

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));

  nextProc.on("exit", (code) => {
    if (dbProc && !dbProc.killed) dbProc.kill("SIGTERM");
    process.exit(code ?? 0);
  });
}

main().catch((err) => {
  console.error("[dev] Launcher failed:", err);
  process.exit(1);
});
