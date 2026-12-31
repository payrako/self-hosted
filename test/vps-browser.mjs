// Use only on an isolated, disposable VPS test installation. Registration,
// API key and payment are synthetic. Keep all credentials in memory.
import { chromium, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
if (process.env.PAYRAKO_TEST_VPS !== "isolated")
  throw Error("Disposable VPS fixture required");
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1440, height: 960 },
  });
  const email = randomUUID() + "@example.org";
  const password = randomUUID() + "-sandbox";
  const button = (name) => page.getByRole("button", { name, exact: true });
  const input = (name) => page.locator("input[name=" + name + "]");
  const origin = "http://127.0.0.1:14601";
  await page.goto(origin + "/?signup=1&lang=fr");
  await input("email").fill(email);
  await button("Recevoir un code").click();
  await expect(input("code")).toBeVisible({ timeout: 12000 });
  const code = execFileSync("./payrako", ["code"], {
    input: email + "\n",
    encoding: "utf8",
  }).trim();
  if (!/^\d{8}$/.test(code)) throw Error("Missing registration code");
  await input("code").fill(code);
  await input("password").fill(password);
  await input("name").fill("Camille Laurent");
  await button("Créer mon compte").click();
  await input("organizationName").fill("Atelier Horizon");
  await input("merchantName").fill("Boutique Test");
  await button("Créer mon espace").click();
  await button("Développeurs").click();
  await button("Créer une clé").click();
  await input("name").fill("Sandbox VPS");
  await page.getByRole("switch", { name: "Encaissements" }).click();
  await page.getByRole("switch", { name: "Remboursements" }).click();
  await input("password").fill(password);
  const response = page.waitForResponse(
    (res) =>
      res.url() === origin + "/credentials/access" &&
      res.request().method() === "POST",
  );
  await page.locator('[role=dialog] button[type="submit"]').click();
  const { secret } = await (await response).json();
  if (!secret?.startsWith("prk_test_")) throw Error("Expected a sandbox key");
  const api = "http://127.0.0.1:14600/v1/operations";
  const headers = {
    Authorization: "Bearer " + secret,
    "Idempotency-Key": randomUUID(),
  };
  const data = { kind: "payment", currency: "EUR", amount: 4900 };
  const payment = await page.request.post(api, { headers, data });
  assert.equal(payment.status(), 201);
  const { id } = await payment.json();
  assert.ok(id);
  const replay = await page.request.post(api, { headers, data });
  assert.equal((await replay.json()).id, id);
  await expect
    .poll(
      async () => {
        const result = await page.request.get(api + "/" + id, { headers });
        return (await result.json()).state;
      },
      { timeout: 20000 },
    )
    .toBe("succeeded");
  console.log("Personal account, merchant, sandbox payment and replay OK.");
  const send = async (command) => {
    const answer = await page.request.post(api, {
      headers: { ...headers, "Idempotency-Key": randomUUID() },
      data: command,
    });
    assert.equal(answer.status(), 201);
    return (await answer.json()).id;
  };
  const fetchOperation = async (ref) =>
    (await page.request.get(api + "/" + ref, { headers })).json();
  const paymentId = await send({ ...data, scenario: "action" });
  await expect
    .poll(async () => (await fetchOperation(paymentId)).state, {
      timeout: 15000,
    })
    .toBe("requires_action");
  const operation = await fetchOperation(paymentId);
  assert.ok(operation.link);
  const payer = await browser.newPage();
  await payer
    .goto("http://127.0.0.1:14602/?token=" + encodeURIComponent(operation.link))
    .catch(() => {
      throw Error("Sandbox checkout unavailable");
    });
  await payer
    .getByRole("button", { name: "Confirmer la simulation" })
    .click({ timeout: 8500 });
  await expect
    .poll(async () => (await fetchOperation(paymentId)).state, {
      timeout: 15000,
    })
    .toBe("succeeded");
  const refundId = await send({
    kind: "refund",
    currency: "EUR",
    amount: 1200,
    parent: paymentId,
  });
  await expect
    .poll(async () => (await fetchOperation(refundId)).state, {
      timeout: 15000,
    })
    .toBe("succeeded");
  console.log("Checkout, confirmation and partial sandbox refund OK");
} finally {
  await browser.close();
}
