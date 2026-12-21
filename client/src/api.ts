// Standalone action client: POSTs {action, args} to the local API middleware.
import type { Actions } from "../../server/src/actions";
export async function fileToBase64(file: File): Promise<{ dataBase64: string; mimeType: string }> {
  const buf = new Uint8Array(await file.arrayBuffer());
  let bin = "";
  for (let i = 0; i < buf.length; i += 0x8000)
    bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
  return { dataBase64: btoa(bin), mimeType: file.type || "application/octet-stream" };
}
export const api = new Proxy({}, {
  get: (_t, action: string) => async (args: unknown) => {
    const res = await fetch("/api/actions", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ action, args: args ?? {} }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body?.error || `Request failed (${res.status})`);
    return body.result;
  },
}) as { [K in keyof typeof Actions]: (args: any) => Promise<any> };
