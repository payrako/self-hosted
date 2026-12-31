import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { randomUUID } from "node:crypto";
process.loadEnvFile(".env");
const start = performance.now();
async function api(
  path,
  body,
  key = randomUUID(),
  token = process.env.API_KEY,
  method = body ? "POST" : "GET",
) {
  const res = await fetch(
    "http://127.0.0.1:" +
      Number(process.env.PAYRAKO_TEST_API_PORT || 4600) +
      "/v1/" +
      path,
    {
      method,
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
        "Idempotency-Key": key,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(4000),
    },
  );
  const result = await res.json();
  assert.ok(res.ok, result.code);
  return result;
}
async function until(fn) {
  for (let i = 0; i < 100; i++) {
    const value = await fn();
    if (value) return value;
    await wait(200);
  }
  throw Error("Timed out waiting for expected state");
}
const capabilities = await api("capabilities");
assert.equal(capabilities.atlas.payment, "simulated");
assert.equal(capabilities.boreal.payment, "simulated");
const prior = await api("rules");
const policy = {
  schema: 1,
  strategy: "priority",
  order: ["atlas", "boreal"],
  fallback: true,
};
const input = {
  kind: "payment",
  amount: 4900,
  currency: "EUR",
  scenario: "unavailable",
};
const key = randomUUID();
const preview = await api("simulate", { key, policy, request: input });
const version = await api("rules", {
  policy: JSON.stringify(policy),
  expected: prior.version,
});
try {
  const payment = await api("operations", input, key);
  assert.deepEqual(payment.routing, preview);
  const settled = await until(async () => {
    const row = await api("operations/" + payment.id);
    return row.state === "succeeded" && row.events.at(-1).status === "delivered"
      ? row
      : null;
  });
  assert.deepEqual(settled.attempts.map((a) => a.status).sort(), [
    "confirmed",
    "not_sent",
  ]);
  const event = settled.events.at(-1);
  const response = await fetch(
    "http://127.0.0.1:" +
      Number(process.env.PAYRAKO_TEST_RECEIVER_PORT || 4618) +
      "/received/" +
      event.id,
  );
  assert.equal((await response.json()).verified, true);
  console.log(
    "Signed webhook after %d ms; recovered via second simulator",
    Math.round(performance.now() - start),
  );
  const child = await api("operations", {
    kind: "refund",
    parent: payment.id,
    currency: "EUR",
    amount: 1200,
  });
  await until(
    async () => (await api("operations/" + child.id)).state === "succeeded",
  );
  console.log("Refund confirmed on original provider");
} finally {
  await api("rules", { expected: version.version, policy: prior.policy });
}
