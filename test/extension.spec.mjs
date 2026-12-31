import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";

// Run only against a fresh, disposable sandbox with the example extension enabled.
if (process.env.PAYRAKO_E2E_COBALT === "1") {
  test("connect, reorder, weight and route an optional sandbox processor", async ({
    page,
    request,
  }) => {
    const local = (port) => "http://127.0.0.1:" + Number(port);
    const origin = local(process.env.PAYRAKO_TEST_API_PORT || 4600);
    const api = async (path, data) => {
      const res = await request.fetch(origin + "/v1/" + path, {
        method: data ? "POST" : "GET",
        headers: {
          authorization: "Bearer " + process.env.API_KEY,
          "Idempotency-Key": randomUUID(),
        },
        data,
      });
      expect(res.ok(), path + " " + res.status()).toBeTruthy();
      return res.json();
    };
    const initial = await api("rules");
    expect(initial.version).toBe(1);
    expect((await api("capabilities")).cobalt.payment).toBe("simulated");
    expect((await api("accounts")).enabled).not.toContain("cobalt");
    await page.goto(local(process.env.PAYRAKO_TEST_DASHBOARD_PORT || 4601));
    await page
      .locator("input[name=password]")
      .fill(process.env.DASHBOARD_PASSWORD);
    const button = (name) => page.getByRole("button", { name, exact: true });
    await button("Se connecter").click();
    await button("Connecteurs").click();
    await page.getByLabel("Rechercher un PSP").fill("cobalt");
    await button("Connecter").click();
    await button("Configurer le routage").click();
    await page.getByLabel("Ajouter un PSP").selectOption("cobalt");
    await button("Monter cobalt").click();
    await button("Monter cobalt").click();
    await page.getByLabel("Stratégie").selectOption("weighted");
    await page.getByLabel("Cobalt (%)").fill("60");
    await expect(button("Publier la règle")).toBeDisabled();
    await page.getByLabel("Atlas (%)").fill("20");
    await page.getByLabel("Boreal (%)").fill("20");
    await expect(button("Publier la règle")).toBeEnabled();
    await page.setViewportSize({ width: 375, height: 900 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    const checks = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(checks.violations.map((v) => v.id)).toEqual([]);
    await page.setViewportSize({ width: 1440, height: 900 });
    await button("Publier la règle").click();
    await expect(page.locator(".ruleCards").getByRole("status")).toContainText(
      "Version publiée",
    );
    expect((await api("rules")).policy.weights).toEqual({
      cobalt: 60,
      atlas: 20,
      boreal: 20,
    });
    await page.getByLabel("Stratégie").selectOption("priority");
    await button("Simuler").click();
    await expect(page.locator(".ruleCards").getByRole("status")).toContainText(
      /^cobalt/,
    );
    await page.getByLabel("Devise du test").selectOption("JPY");
    await button("Simuler").click();
    await expect(page.locator(".ruleCards").getByRole("status")).toContainText(
      /^atlas/,
    );
    await button("Publier la règle").click();
    await expect(page.locator(".ruleCards").getByRole("status")).toContainText(
      "Version publiée",
    );
    const payment = await api("operations", {
      kind: "payment",
      currency: "EUR",
      amount: 4900,
    });
    expect(payment.routing.order[0]).toBe("cobalt");
    await expect
      .poll(async () => (await api("operations/" + payment.id)).state)
      .toBe("succeeded");
    await button("Paiements").click();
    await page
      .getByRole("combobox", { name: "PSP", exact: true })
      .selectOption("cobalt");
    await expect(page.locator(".payments table")).toContainText("Cobalt");
    const { version } = await api("rules");
    await api("rules", { expected: version, policy: initial.policy });
    const refund = await api("operations", {
      kind: "refund",
      currency: "EUR",
      amount: 4900,
      parent: payment.id,
    });
    expect(refund.routing.order).toEqual(["cobalt"]);
    await expect
      .poll(async () => (await api("operations/" + refund.id)).state)
      .toBe("succeeded");
    await api("accounts", { provider: "cobalt", enabled: false });
  });
}
