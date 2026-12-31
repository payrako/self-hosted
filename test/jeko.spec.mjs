import { waitForVisualReady } from "./visual-ready.mjs";
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { randomUUID } from "node:crypto";

if (process.env.PAYRAKO_E2E_JEKO === "1") {
  test("direct Jèko payments open only an operator URL or stay on the USSD screen", async ({
    page,
    request,
    context,
  }) => {
    test.setTimeout(90000);
    const origin =
      "http://127.0.0.1:" + Number(process.env.PAYRAKO_TEST_API_PORT || 4600);
    const api = async (path, data) => {
      const response = await request.fetch(origin + "/v1/" + path, {
        method: data ? "POST" : "GET",
        data,
        headers: {
          Authorization: "Bearer " + process.env.API_KEY,
          "Idempotency-Key": randomUUID(),
        },
      });
      expect(response.ok(), path + " " + response.status()).toBe(true);
      return response.json();
    };
    const initial = await api("rules");
    expect(initial.version).toBe(1);
    expect((await api("accounts")).enabled).not.toContain("jeko");
    expect((await api("capabilities")).jeko.payment).toBe("sandbox");
    const outbound = [];
    await context.route("**/*", (route) => {
      if (new URL(route.request().url()).hostname !== "127.0.0.1") {
        outbound.push(new URL(route.request().url()).origin);
        return route.abort();
      }
      return route.continue();
    });
    const button = (name) => page.getByRole("button", { name, exact: true });
    const select = (name, value) =>
      page.getByRole("combobox", { name, exact: true }).selectOption(value);
    await page.goto(
      "http://127.0.0.1:" +
        Number(process.env.PAYRAKO_TEST_DASHBOARD_PORT || 4601),
    );
    await page
      .locator("input[name=password]")
      .fill(process.env.DASHBOARD_PASSWORD);
    await button("Se connecter").click();
    await button("Connecteurs").click();
    await page.getByLabel("Rechercher un PSP").fill("Jèko");
    await button("Connecter").click();
    await button("Configurer le routage").click();
    await select("Ajouter un PSP", "jeko");
    await select("Parcours de paiement", "jeko");
    await page.getByLabel("Numéro de test").fill("+2250700000000");
    await button("Simuler").click();
    await expect(page.locator(".ruleCards").getByRole("status")).toContainText(
      "jeko",
    );
    await button("Publier la règle").click();
    await expect(page.locator(".ruleCards").getByRole("status")).toContainText(
      "Version publiée",
    );
    await button("Paiements").click();
    for (const method of ["wave", "mtn", "orange", "moov", "djamo"]) {
      await button("Nouvelle opération").click();
      await select("Parcours de paiement", "jeko");
      await expect(
        page.getByRole("combobox", { name: "Devise", exact: true }),
      ).toHaveValue("XOF");
      await select("Opérateur", method);
      const create = page.getByRole("button", { name: /Lancer la simulation/ });
      const phone = page.getByLabel("Numéro de test");
      await phone.fill("0700000000");
      await expect(create).toBeDisabled();
      await phone.fill("+2250700000000");
      if (method === "wave") {
        await page.setViewportSize({ width: 375, height: 900 });
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(375);
        await waitForVisualReady(page);
        const checks = await new AxeBuilder({ page })
          .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
          .analyze();
        expect(
          checks.violations.map((v) => [
            v.id,
            v.nodes[0].target,
            v.nodes[0].failureSummary,
          ]),
        ).toEqual([]);
        await page.setViewportSize({ width: 1440, height: 900 });
      }
      await create.click();
      const panel = page.locator(".drawer");
      await expect(panel).toBeVisible();
      if (method === "mtn" || method === "moov") {
        await expect(panel).toContainText("USSD", { timeout: 10000 });
        await expect(panel.locator("a.checkoutLink")).toHaveCount(0);
      } else {
        const link = panel.getByRole("link", { name: /Continuer avec/ });
        await expect(link).toBeVisible({ timeout: 10000 });
        const open = context.waitForEvent("page");
        await link.click();
        const operator = await open;
        await expect(operator).toHaveURL(
          new RegExp(
            "^http://127\\.0\\.0\\.1:" +
              Number(process.env.JEKO_TEST_PORT || 4619) +
              "/operator/",
          ),
        );
        await operator
          .getByRole("button", { name: "Confirmer la simulation" })
          .click();
        await expect(
          operator.getByText("Paiement de test confirmé.", { exact: false }),
        ).toBeVisible();
        await operator.close();
      }
      await expect(panel.locator(".timeline")).toContainText("Réussie", {
        timeout: 16000,
      });
      await expect(panel.locator("a.checkoutLink")).toHaveCount(0);
      expect(
        await page.evaluate(() =>
          JSON.stringify([localStorage, sessionStorage]).includes(
            "2250700000000",
          ),
        ),
      ).toBe(false);
      await button("Fermer").click();
    }
    const history = await api("operations?provider=jeko");
    expect(history.items).toHaveLength(5);
    for (const item of history.items) {
      const op = await api("operations/" + item.id);
      expect(op.attempts).toHaveLength(1);
      expect(op.state).toBe("succeeded");
      expect(op.actions).toEqual([]);
      expect(op.reviews).toEqual([]);
    }
    expect(outbound).toEqual([]);
  });
}
