import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";

test("export a draft, import through API and preserve routing for in-flight payments", async ({
  page,
  request,
}) => {
  const base =
    "http://127.0.0.1:" +
    Number(process.env.PAYRAKO_TEST_API_PORT || 4600) +
    "/v1/";
  const api = async (path, data, key = randomUUID()) => {
    const response = await request.fetch(base + path, {
      method: data ? "POST" : "GET",
      data,
      headers: {
        authorization: "Bearer " + process.env.API_KEY,
        "Idempotency-Key": key,
      },
    });
    expect(response.ok()).toBe(true);
    return response.json();
  };
  const prior = await api("rules");
  await page.goto("/");
  await page
    .locator("input[name=password]")
    .fill(process.env.DASHBOARD_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await page.getByRole("button", { name: "Routage", exact: true }).click();
  await page.getByLabel("Stratégie").selectOption("weighted");
  const slider = page.locator("input[type=range]");
  const weights = page.locator(".distribution input");
  await expect(slider.or(weights.first())).toBeVisible();
  const extended = await weights.count();
  if (extended) {
    // Additional processors use an explicit distribution instead of the two-processor slider.
    const others = extended - 1;
    await page.getByLabel("Atlas (%)").fill("35");
    const peers = page.locator(
      '.distribution input:not([aria-label="Atlas (%)"])',
    );
    for (let i = 0; i < others; i++)
      await peers
        .nth(i)
        .fill(String(Math.floor(65 / others) + (i < 65 % others ? 1 : 0)));
  } else await slider.fill("35");
  const download = page.waitForEvent("download");
  await page.getByRole("link", { name: "Exporter" }).click();
  const text = await readFile(await (await download).path(), "utf8");
  const policy = JSON.parse(text);
  if (extended) {
    expect(policy.weights.atlas).toBe(35);
    expect(Object.values(policy.weights).reduce((sum, n) => sum + n, 0)).toBe(
      100,
    );
  } else expect(policy.atlasWeight).toBe(35);
  const key = randomUUID();
  const input = {
    kind: "payment",
    currency: "EUR",
    amount: 4900,
    scenario: "action",
  };
  const simulate = (policy) => api("simulate", { policy, request: input, key });
  const explain = await simulate(policy);
  expect(await simulate(text)).toEqual(explain);
  const version = await api("rules", { expected: prior.version, policy: text });
  try {
    const op = await api("operations", input, key);
    expect(op.routing).toEqual(explain);
    expect(op.version).toEqual(version.version);
    await api("rules", { expected: version.version, policy: prior.policy });
    const detail = await api("operations/" + op.id);
    expect(detail.version).toBe(version.version);
    expect(detail.routing).toEqual(explain);
  } finally {
    const latest = await api("rules");
    if (latest.version === version.version)
      await api("rules", { expected: version.version, policy: prior.policy });
  }
});
