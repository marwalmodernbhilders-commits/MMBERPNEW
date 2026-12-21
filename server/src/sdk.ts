// Minimal standalone shim for the hosted space SDK surface this app uses.
import { z } from "zod";
import type { LibSQLDatabase } from "drizzle-orm/libsql";
export { z };
export type Ctx = {
  db: <T extends Record<string, unknown>>() => LibSQLDatabase<T>;
  blobs: {
    put: (key: string, bytes: Uint8Array, opts?: { contentType?: string }) => Promise<void>;
    getUrl: (key: string) => Promise<string>;
    delete: (key: string) => Promise<void>;
  };
  invalidateQueries: () => void;
  viewer?: { isOwner: boolean; source: string; role?: string;
    onBehalfOf?: { role: string } };
};
export type ActionsModule = Record<string, unknown>;
export function defineAction<R extends z.ZodTypeAny, S extends z.ZodTypeAny>(cfg: {
  description?: string; request: R; response: S;
  handler: (ctx: Ctx, args: z.infer<R>) => Promise<z.infer<S>>;
}) { return cfg; }
