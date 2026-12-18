const encoder = new TextEncoder();
export const limit = 16384;
function bytes(
  path: string,
  time: string,
  id: string,
  key: string,
  body: Uint8Array,
) {
  const prefix = encoder.encode(
    ["v1", "POST", path, time, id, key, ""].join("\n"),
  );
  const all = new Uint8Array(prefix.length + body.length);
  all.set(prefix);
  all.set(body, prefix.length);
  return all;
}
function hmac(secret: string) {
  if (secret.length < 32) throw Error("CONFIG");
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}
export function hex(buffer: ArrayBuffer) {
  return Array.from(new Uint8Array(buffer), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function sign(
  path: string,
  body: string,
  key: string,
  secret: string,
  id = crypto.randomUUID(),
  time = String(Math.floor(Date.now() / 1000)),
) {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmac(secret),
    bytes(path, time, id, key, encoder.encode(body)),
  );
  return {
    "Content-Type": "application/json",
    "X-LendLoop-Version": "v1",
    "X-LendLoop-Timestamp": time,
    "X-LendLoop-Request-Id": id,
    "X-LendLoop-Event-Key": key,
    "X-LendLoop-Signature": "sha256=" + hex(signature),
  };
}
export async function verify(req: Request, path: string, secret: string) {
  const get = (k: string) => req.headers.get("X-LendLoop-" + k) ?? "";
  const time = get("Timestamp"),
    id = get("Request-Id"),
    key = get("Event-Key"),
    sig = get("Signature");
  const url = new URL(req.url);
  if (
    req.method !== "POST" ||
    url.pathname !== path ||
    url.search ||
    get("Version") !== "v1" ||
    !/^application\/json(;\s*charset=utf-8)?$/i.test(
      req.headers.get("content-type") ?? "",
    ) ||
    !/^\d{10}$/.test(time) ||
    Math.abs(Number(time) - Math.floor(Date.now() / 1000)) > 300 ||
    !/^[a-f0-9-]{36}$/.test(id) ||
    !/^[a-zA-Z0-9:_-]{1,160}$/.test(key) ||
    !/^sha256=[a-f0-9]{64}$/.test(sig) ||
    !req.body
  )
    return null;
  const raw = new Uint8Array(limit),
    reader = req.body.getReader();
  let n = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    if (n + value.length > limit) {
      await reader.cancel();
      return null;
    }
    raw.set(value, n);
    n += value.length;
  }
  const body = raw.slice(0, n);
  const mac = Uint8Array.from(sig.slice(7).match(/../g)!, (x) =>
    parseInt(x, 16),
  );
  if (
    !(await crypto.subtle.verify(
      "HMAC",
      await hmac(secret),
      mac,
      bytes(path, time, id, key, body),
    ))
  )
    return null;
  return {
    id,
    key,
    text: new TextDecoder("utf-8", { fatal: true }).decode(body),
  };
}
