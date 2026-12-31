import { createServer } from "node:http";
import { createHmac, timingSafeEqual } from "node:crypto";
// Disposable local merchant sink. Records identifiers only.
const events = new Map();
createServer(async (req, res) => {
  const tenant = req.headers["payrako-tenant"];
  const key =
    typeof tenant === "string" &&
    /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(tenant)
      ? createHmac("sha256", process.env.SIGNING_KEY)
          .update("payrako:tenant:" + tenant)
          .digest("hex")
      : tenant === "demo"
        ? process.env.SIGNING_KEY
        : tenant === "second"
          ? process.env.SECOND_SIGNING_KEY
          : null;
  if (req.method === "GET" && req.url === "/health") {
    res.end("ok");
    return;
  }
  if (req.method === "GET" && req.url.startsWith("/received/")) {
    const value = events.get(req.url.split("/").pop());
    res.writeHead(value ? 200 : 404).end(JSON.stringify(value ?? {}));
    return;
  }
  if (req.method !== "POST" || req.url !== "/events" || !key)
    return res.writeHead(400).end();
  let raw = "";
  for await (const part of req) {
    raw += part;
    if (raw.length > 8192) return res.writeHead(413).end();
  }
  const [time, mac, ...extra] = (req.headers["payrako-signature"] ?? "").split(
    ".",
  );
  const digest = createHmac("sha256", key)
    .update(time + "." + raw)
    .digest();
  if (
    extra.length ||
    !/^\d{13}$/.test(time) ||
    Math.abs(Date.now() - Number(time)) > 300000 ||
    !/^[a-f0-9]{64}$/.test(mac) ||
    !timingSafeEqual(digest, Buffer.from(mac, "hex"))
  )
    return res.writeHead(401).end();
  try {
    const event = JSON.parse(raw);
    events.set(event.id, {
      id: event.id,
      operation: event.operation,
      verified: true,
    });
    if (events.size > 1000) events.delete(events.keys().next().value);
    res.writeHead(204).end();
  } catch {
    res.writeHead(400).end();
  }
}).listen(8080);
