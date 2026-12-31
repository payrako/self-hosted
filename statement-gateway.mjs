// One read-only directory and bearer credential per merchant stream.
// Bind to loopback. Terminate TLS and apply rate limits at the reverse proxy.
import { createServer } from "node:http";
import { createHash, timingSafeEqual } from "node:crypto";
import { constants } from "node:fs";
import { open, realpath, stat } from "node:fs/promises";
import { join } from "node:path";

const maxBytes = 256 * 1024;
const digest = (value) => createHash("sha256").update(value).digest();

async function read(directory, sequence) {
  const file = await open(
    join(directory, sequence + ".csv"),
    constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK,
  );
  try {
    const before = await file.stat();
    if (
      !before.isFile() ||
      !before.size ||
      before.size > maxBytes ||
      before.nlink !== 1
    )
      throw Error("Invalid statement");
    const buffer = Buffer.alloc(before.size);
    let offset = 0;
    while (offset < buffer.length) {
      const { bytesRead } = await file.read(
        buffer,
        offset,
        buffer.length - offset,
        offset,
      );
      if (!bytesRead) throw Error("Incomplete statement");
      offset += bytesRead;
    }
    const after = await file.stat();
    if (before.size !== after.size || before.mtimeMs !== after.mtimeMs)
      throw Error("File changed");
    return new TextDecoder("utf-8", { fatal: true }).decode(buffer);
  } finally {
    await file.close();
  }
}

export async function gateway(folder, token) {
  if (!folder || !token || !/^[A-Za-z0-9_-]{32,128}$/.test(token))
    throw Error(
      "Provide a dedicated directory and a 32–128 character base64url token",
    );
  const directory = await realpath(folder);
  if (!(await stat(directory)).isDirectory()) throw Error("Invalid directory");
  const credential = digest("Bearer " + token);
  return createServer(
    { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 4096 },
    async (req, res) => {
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("X-Content-Type-Options", "nosniff");
      const finish = (code, body) => {
        res.writeHead(code);
        res.end(body);
      };
      if (!timingSafeEqual(digest(req.headers.authorization ?? ""), credential))
        return finish(401);
      if (req.method !== "GET") return finish(405);
      const match = /^\/statements\?sequence=([1-9]\d{0,9})$/.exec(req.url);
      if (!match || Number(match[1]) > 2147483647) return finish(400);
      try {
        const csv = await read(directory, match[1]);
        res.setHeader("Content-Type", "application/json; charset=utf-8");
        finish(200, JSON.stringify({ sequence: Number(match[1]), csv }));
      } catch (error) {
        // Only an absent file means "not published yet". A missing mount is a fault.
        if (
          error.code === "ENOENT" &&
          (await stat(directory).then(
            (s) => s.isDirectory(),
            () => false,
          ))
        )
          return finish(204);
        finish(503);
      }
    },
  );
}

if (import.meta.main) {
  const port = Number(process.env.PAYRAKO_STATEMENT_PORT ?? 8097);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw Error("Invalid gateway port");
  const server = await gateway(
    process.env.PAYRAKO_STATEMENT_DIR,
    process.env.PAYRAKO_STATEMENT_TOKEN,
  );
  server.listen(port, "127.0.0.1");
}
