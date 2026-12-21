import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import fs from "node:fs";
import path from "node:path";
import * as schema from "./schema";

const root = process.cwd();
fs.mkdirSync(path.join(root, "data"), { recursive: true });
fs.mkdirSync(path.join(root, "uploads"), { recursive: true });
const client = createClient({
  url: process.env.DATABASE_URL || "file:./data/marwal.db",
  authToken: process.env.DATABASE_AUTH_TOKEN || undefined,
});
const db = drizzle(client, { schema });
let ready: Promise<void> | null = null;
async function ensureDb() {
  if (!ready) ready = (async () => {
    try { await client.execute("SELECT 1 FROM records LIMIT 1"); return; } catch { /* fresh db */ }
    const dir = path.join(root, "drizzle");
    for (const f of fs.readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
      const sql = fs.readFileSync(path.join(dir, f), "utf8");
      for (const stmt of sql.split("--> statement-breakpoint")) {
        const s = stmt.trim();
        if (s) await client.execute(s);
      }
    }
  })();
  return ready;
}
const blobPath = (key: string) =>
  path.join(root, "uploads", key.replace(/[^\w.\-/]+/g, "_"));
export async function makeCtx() {
  await ensureDb();
  return {
    db: () => db,
    blobs: {
      put: async (key: string, bytes: Uint8Array, opts?: { contentType?: string }) => {
        const p = blobPath(key);
        fs.mkdirSync(path.dirname(p), { recursive: true });
        fs.writeFileSync(p, bytes);
        fs.writeFileSync(p + ".meta.json", JSON.stringify({ contentType: opts?.contentType || "application/octet-stream" }));
      },
      getUrl: async (key: string) => "/api/files/" + encodeURIComponent(key),
      delete: async (key: string) => {
        fs.rmSync(blobPath(key), { force: true });
        fs.rmSync(blobPath(key) + ".meta.json", { force: true });
      },
    },
    invalidateQueries: () => undefined,
    // Standalone copy has no login: local owner preview (see README).
    viewer: { isOwner: true, source: "local" },
  };
}
export function readBlob(key: string): { bytes: Buffer; contentType: string } | null {
  const p = blobPath(key);
  if (!fs.existsSync(p)) return null;
  let contentType = "application/octet-stream";
  try { contentType = JSON.parse(fs.readFileSync(p + ".meta.json", "utf8")).contentType || contentType; } catch { /* keep */ }
  return { bytes: fs.readFileSync(p), contentType };
}
