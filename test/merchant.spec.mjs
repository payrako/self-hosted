import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

if (process.env.PAYRAKO_E2E_MERCHANT === "fixture") {
  test("merchant credentials and explicit direct payment against the isolated fake transport", async ({
    page,
    request,
  }) => {
    test.setTimeout(65000);
    const origin =
      "http://127.0.0.1:" + Number(process.env.PAYRAKO_TEST_DASHBOARD_PORT);
    const url = origin + "/jeko/access";
    const headers = { Origin: origin, "X-Payrako-Intent": "merchant-trial" };
    expect(
      (
        await request.post(url, { headers, data: { action: "state" } })
      ).status(),
    ).toBe(403);
    const external = [];
    await page.route("**/*", (route) => {
      if (new URL(route.request().url()).origin === origin)
        return route.continue();
      external.push(new URL(route.request().url()).origin);
      return route.abort();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const password = async () =>
      page
        .getByLabel("Mot de passe Payrako", { exact: true })
        .fill(process.env.DASHBOARD_PASSWORD);
    await page.goto(origin + "/jeko");
    await expect(page.getByText("Argent réel")).toBeVisible();
    await expect(page.getByText("Aucun paiement réel")).toHaveCount(0);
    await page.goto(origin);
    await page
      .locator("input[name=password]")
      .fill(process.env.DASHBOARD_PASSWORD);
    await button("Se connecter").click();
    await button("Connecteurs").click();
    await page.getByRole("link", { name: /Compte marchand Jèko/ }).click();
    await expect(page).toHaveURL(origin + "/jeko");
    await expect(button("Vérifier mes clés")).toBeVisible();
    expect(
      (
        await page.request.post(url, {
          headers: { ...headers, Origin: "https://other.example" },
          data: { action: "state" },
        })
      ).status(),
    ).toBe(403);
    const capture = async (name) => {
      if (process.env.PAYRAKO_CAPTURE_FIXTURE)
        await page.screenshot({
          path: process.env.PAYRAKO_CAPTURE_FIXTURE + "/" + name + ".png",
          fullPage: true,
        });
    };
    await capture("keys");
    await page.setViewportSize({ width: 375, height: 850 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(375);
    await capture("mobile");
    const axe = async () => {
      const result = await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
        .analyze();
      expect(
        result.violations.map((v) => [v.id, v.nodes.map((n) => n.target)]),
      ).toEqual([]);
    };
    await axe();
    const key = "fake-only-for-browser";
    const verify = async (value) => {
      await page.locator("input[name=apiKeyId]").fill("fixture-key-id");
      await page.locator("input[name=apiKey]").fill(value);
      const response = page.waitForResponse(url);
      await button("Vérifier mes clés").click();
      expect(await (await response).text()).not.toContain(value);
    };
    await verify("bad-fixture-key");
    await expect(page.getByRole("main").getByRole("alert")).toBeVisible();
    await expect(page.locator("input[name=apiKey]")).toHaveValue("");
    await verify(key);
    await expect(page.getByRole("combobox")).toContainText("Atelier fictif");
    await page
      .locator("input[name=successUrl]")
      .fill("https://shop.example/return");
    await password();
    await button("Enregistrer le magasin").click();
    await expect(button("Vérifier la demande")).toBeVisible();
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Atelier fictif" }),
    ).toBeVisible();
    expect(
      await page.evaluate(() => JSON.stringify([localStorage, sessionStorage])),
    ).not.toContain(key);
    await page.locator("input[name=amount]").fill("100");
    await page.locator("select[name=method]").selectOption("mtn");
    await page.locator("input[name=phone]").fill("+2250500000000");
    await button("English").click();
    await expect(button("Review request")).toBeVisible();
    await expect(page.locator("input[name=phone]")).toHaveValue(
      "+2250500000000",
    );
    await expect(page.locator("select[name=method]")).toHaveValue("mtn");
    await button("Français").click();
    await button("Vérifier la demande").click();
    await expect(page.getByText("+2250500000000")).toBeVisible();
    await expect(page.getByRole("checkbox")).not.toBeChecked();
    await capture("review");
    await axe();
    await page.setViewportSize({ width: 1440, height: 950 });
    const consent = async () => page.getByRole("checkbox").check();
    await consent();
    await page.locator("input[name=password]").fill("wrong-password");
    await button("Demander 100 F CFA").click();
    await expect(page.getByRole("main").getByRole("alert")).toContainText(
      "incorrect",
    );
    await password();
    await consent();
    await button("Demander 100 F CFA").click();
    await expect(page.getByText(/USSD/)).toBeVisible();
    await expect(page.locator(".checkoutLink")).toHaveCount(0);
    await button("Vérifier le statut").click();
    await expect(
      page.getByRole("heading", { name: "Paiement confirmé" }),
    ).toBeVisible();
    await capture("receipt");
    await button("Supprimer les clés").click();
    await password();
    await button("Supprimer les clés locales").click();
    await expect(button("Vérifier mes clés")).toBeVisible();
    expect(external).toEqual([]);
  });
}
