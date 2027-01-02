import http from "node:http";
import { z } from "zod";
import { DEVICE_ROLES, DEVICE_TYPES, ROLE_OF_TYPE } from "@/lib/local-hub/model";
import { requests } from "@/lib/local-hub/protocol";
import { restoreFiles } from "./backup";
import { CONSOLE_PAGE } from "./console-page";
import { hasAutostart, setAutostart } from "./autostart";
import type { Hub } from "./hub";
import { Problem } from "./problem";
import { readiness, trustHere } from "./readiness";
import { SecretFile } from "./secrets";
import { CloudError } from "./cloud";

const BY = "the Hub's computer";
const MAX_BODY = 256 * 1024 * 1024;

async function bodyOf(request: http.IncomingMessage) {
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of request) { size += (part as Buffer).length; if (size > MAX_BODY) throw new Problem("TOO_LARGE", "This file is too large."); parts.push(part as Buffer); }
  return Buffer.concat(parts);
}

/**
 * The page for whoever sits at this computer. It listens on this computer only. Other websites cannot use it:
 * the address has to be exactly this one, and every change carries a header that a foreign page may not send.
 */
export class Console {
  private server: http.Server;
  constructor(private hub: Hub, private leave: (code: number) => void) {
    this.server = http.createServer((request, response) => void this.serve(request, response));
  }
  listen(port: number) { return new Promise<void>((done, fail) => { this.server.once("error", fail); this.server.listen(port, "127.0.0.1", () => { this.server.off("error", fail); done(); }); }); }
  close() { this.server.closeAllConnections(); this.server.close(); }

  private async serve(request: http.IncomingMessage, response: http.ServerResponse) {
    const port = this.hub.config.consolePort;
    const here = [`127.0.0.1:${port}`, `localhost:${port}`];
    const { origin, host } = request.headers;
    response.setHeader("Cache-Control", "no-store").setHeader("X-Content-Type-Options", "nosniff");
    if (!here.includes(host ?? "") || (origin && !here.some((h) => origin === `http://${h}`))) return void response.writeHead(403).end();
    const url = new URL(request.url ?? "/", `http://${host}`);
    try {
      if (request.method === "GET" && url.pathname === "/") return void response.setHeader("Content-Type", "text/html; charset=utf-8").setHeader("Content-Security-Policy", "default-src 'none'; connect-src 'self'; img-src data:; style-src 'unsafe-inline'; script-src 'unsafe-inline'; frame-ancestors 'none'").end(CONSOLE_PAGE);
      if (request.method === "GET" && url.pathname === "/certificate") return void response.setHeader("Content-Type", "application/x-x509-ca-cert").setHeader("Content-Disposition", 'attachment; filename="tableos-local-hub.crt"').end(this.hub.certificate);
      if (!url.pathname.startsWith("/api/") || request.method !== "POST") return void response.writeHead(404).end();
      if (request.headers["x-tableos-console"] !== "1") return void response.writeHead(403).end();
      const answer = await this.act(url.pathname.slice(5), request);
      response.setHeader("Content-Type", "application/json").end(JSON.stringify(answer));
    } catch (error) {
      const readable = error instanceof Problem || error instanceof CloudError;
      const message = error instanceof z.ZodError ? error.issues[0]?.message : readable ? (error as Error).message : error instanceof Error && error.name === "TimeoutError" ? "TableOS did not answer. Check the internet connection." : error instanceof TypeError && /fetch/.test(error.message) ? "TableOS cannot be reached. Check the address and the internet connection." : "This did not work. Look at the activity below.";
      if (!readable && !(error instanceof z.ZodError)) this.hub.store.log("ERROR", (error as Error).message);
      response.writeHead(400, { "Content-Type": "application/json" }).end(JSON.stringify({ error: message }));
    }
  }

  private state() {
    const { hub } = this;
    const { paired } = hub;
    return { folder: hub.folder, status: hub.status(), paired: paired && { ...paired, recoveryCode: undefined }, devices: hub.devices.list(), logs: hub.store.logs(null, null, 60), stations: hub.engine.setup?.stations ?? [], staff: hub.engine.setup?.staff.map((p) => ({ id: p.id, name: p.name, role: p.role })) ?? [], types: DEVICE_TYPES, roles: DEVICE_ROLES, roleOf: ROLE_OF_TYPE, error: hub.cloud.lastError, autostart: hasAutostart() };
  }

  private async act(action: string, request: http.IncomingMessage): Promise<unknown> {
    const { hub } = this;
    const body = await bodyOf(request);
    if (action === "restore") {
      const code = decodeURIComponent(String(request.headers["x-recovery-code"] ?? ""));
      const waiting = hub.engine.counts();
      if (waiting.pending + waiting.review > 0 && request.headers["x-replace-waiting"] !== "1") throw new Problem("WORK_WAITING", `${waiting.pending + waiting.review} entries on this Hub have not reached the cloud. Tick “Replace them anyway” only if this data is damaged. It is kept in the Hub's folder.`);
      // The data file must be closed first, so this is the last thing this process does.
      const { open } = await import("./backup");
      open(body, code);
      await hub.stop();
      const { createdAt } = restoreFiles(hub.folder, body, code, (secrets) => new SecretFile(hub.folder).write(secrets));
      setTimeout(() => this.leave(75), 300);
      return { restored: createdAt };
    }
    const data = body.length ? (JSON.parse(body.toString("utf8")) as Record<string, unknown>) : {};
    switch (action) {
      case "state": return this.state();
      case "pair": { const input = z.object({ url: z.url("Enter the address of TableOS, for example https://example.com"), code: z.string().trim().min(8, "Enter the code from Settings."), name: z.string().trim().min(2, "Give this Hub a name.").max(60) }).parse(data); return hub.pair(input.url, input.code, input.name); }
      case "recovery": return { code: hub.paired?.recoveryCode ?? null };
      case "code": return hub.devices.createCode({ ...requests["code.create"].parse(data), userId: (data.userId as string) || null }, BY);
      case "device": { const input = requests["device.update"].parse(data); const device = hub.devices.update(input, BY); hub.server.disconnect(device.id, input.action === "revoke" ? "REVOKED" : "CHANGED", input.action === "revoke" ? "Access for this device was taken away." : "A manager changed this device."); return device; }
      case "sync": return hub.cloud.now();
      case "backup": return hub.backups.make();
      case "backup-folder": return hub.useBackupFolder(z.object({ folder: z.string().trim().max(260) }).parse(data).folder || null);
      case "computer": return readiness(hub.certificate, { backupFolder: hub.backups.status().folder, dataFolder: hub.folder });
      case "trust":
        // Until the Hub belongs to a restaurant, its certificate is made anew at every start.
        if (!hub.paired) throw new Problem("NOT_PAIRED", "Connect the Hub to a restaurant first.");
        await trustHere(hub.certificate, hub.folder, Boolean(data.on)); return { ok: true };
      case "autostart": setAutostart(Boolean(data.on)); return { on: hasAutostart() };
      case "settings": { const input = z.object({ name: z.string().trim().min(2).max(60) }).parse(data); hub.saveConfig(input); hub.cloud.nudge(); return { ok: true }; }
      case "restart": setTimeout(() => this.leave(75), 200); return { ok: true };
      case "stop": setTimeout(() => this.leave(0), 200); return { ok: true };
      case "diagnostics": return { ...this.state(), staff: undefined, folder: undefined, devices: hub.devices.list().map(({ name, ...d }) => { void name; return d; }), system: { platform: process.platform, node: process.version, memory: process.memoryUsage(), uptimeSeconds: Math.round(process.uptime()) } };
      default: throw new Problem("UNKNOWN", "Unknown action.");
    }
  }
}
