import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { Actions } from "./server/src/actions";
import { makeCtx, readBlob } from "./server/src/runtime";

function apiPlugin(): Plugin {
  const handler = (server: any) => {
    server.middlewares.use(async (req: any, res: any, next: any) => {
      const url = new URL(req.url || "/", "http://localhost");
      if (url.pathname === "/api/actions" && req.method === "POST") {
        try {
          const chunks: Buffer[] = [];
          for await (const c of req) chunks.push(c as Buffer);
          const { action, args } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
          const def: any = (Actions as any)[String(action).toLowerCase()] ?? (Actions as any)[action];
          const found = def ?? Object.entries(Actions as any)
            .find(([k]) => k.toLowerCase() === String(action).toLowerCase())?.[1];
          if (!found) throw new Error("Unknown action: " + action);
          const parsed = found.request ? found.request.parse(args ?? {}) : (args ?? {});
          const result = await found.handler(await makeCtx(), parsed);
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ result }));
        } catch (e: any) {
          res.statusCode = 400;
          res.setHeader("content-type", "application/json");
          res.end(JSON.stringify({ error: e?.message || "Request failed" }));
        }
        return;
      }
      if (url.pathname.startsWith("/api/files/") && req.method === "GET") {
        const key = decodeURIComponent(url.pathname.slice("/api/files/".length));
        const blob = readBlob(key);
        if (!blob) { res.statusCode = 404; res.end("Not found"); return; }
        res.setHeader("content-type", blob.contentType);
        res.setHeader("content-disposition", "inline");
        res.end(blob.bytes);
        return;
      }
      next();
    });
  };
  return { name: "marwal-api", configureServer: handler, configurePreviewServer: handler };
}
export default defineConfig({
  plugins: [tailwindcss(), apiPlugin()],
  server: { port: 5173 },
  preview: { port: 5173 },
});
