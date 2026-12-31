import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtemp, writeFile, symlink, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { once } from "node:events";
import test from "node:test";
import { gateway } from "../statement-gateway.mjs";

test("a local gateway serves a single authenticated read-only stream", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "payrako-gateway-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const token = randomBytes(32).toString("base64url");
  await assert.rejects(gateway(dir, "short"));
  const server = await gateway(dir, token);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  const url =
    "http://127.0.0.1:" + server.address().port + "/statements?sequence=";
  const request = (num, method = "GET", key = token) =>
    fetch(url + num, { method, headers: { Authorization: "Bearer " + key } });
  assert.equal((await request("1", "GET", "wrong")).status, 401);
  assert.equal((await request("1", "POST")).status, 405);
  for (const invalid of ["01", "1&more=2", "../1", "0", "3000000000"])
    assert.equal((await request(invalid)).status, 400);
  assert.equal((await request("1")).status, 204);
  const csv =
    "entry_id,booked_on,currency,amount,reference\nC-1,2026-12-29,XOF,98,P-1";
  await writeFile(join(dir, "1.csv"), csv);
  const result = await request("1");
  assert.equal(result.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(await result.json(), { sequence: 1, csv });
  await symlink(join(dir, "1.csv"), join(dir, "2.csv"));
  await writeFile(join(dir, "3.csv"), Buffer.alloc(262145));
  await writeFile(join(dir, "4.csv"), Buffer.from([255]));
  for (const id of ["2", "3", "4"])
    assert.equal((await request(id)).status, 503);
});
