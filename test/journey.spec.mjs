import AxeBuilder from "@axe-core/playwright";
import { test, expect } from "@playwright/test";
for (const width of [1440, 375]) {
  test(
    "publish, checkout and refund at " + width,
    async ({ page, context }) => {
      await page.setViewportSize({ width, height: 900 });
      const errors = [];
      page.on("pageerror", (error) => errors.push(error.message));
      await page.goto("/");
      await page
        .locator("input[name=password]")
        .fill(process.env.DASHBOARD_PASSWORD);
      const button = (name) => page.getByRole("button", { name, exact: true });
      await button("Se connecter").click();
      await expect(page.locator(".chart")).toBeVisible({ timeout: 12000 });
      await expect(page.locator(".metrics .metric")).toHaveCount(4);
      if (process.env.CAPTURE)
        await page.screenshot({
          path: process.env.CAPTURE + "/overview-" + width + ".png",
          fullPage: true,
        });
      if (width < 930) await button("Menu").click();
      await button("Routage").click();
      await button("Simuler").click();
      await expect(page.getByRole("status")).toContainText("atlas");
      await button("Publier la règle").click();
      await expect(page.getByRole("status")).toContainText("Version publiée");
      if (process.env.CAPTURE)
        await page.screenshot({
          path: process.env.CAPTURE + "/routing-" + width + ".png",
        });
      if (width < 930) await button("Menu").click();
      await button("Paiements").click();
      await button("Nouvelle opération").click();
      await page.getByRole("button", { name: /^Lancer la simulation/ }).click();
      const open = context.waitForEvent("page");
      await page.getByText("Ouvrir le paiement").click({ timeout: 12000 });
      const checkout = await open;
      await checkout.setViewportSize({ width, height: 900 });
      await checkout.getByText("Confirmer la simulation").waitFor();
      if (process.env.CAPTURE)
        await checkout.screenshot({
          path: process.env.CAPTURE + "/checkout-" + width + ".png",
        });
      const checks = await new AxeBuilder({ page: checkout })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze();
      expect(checks.violations.map((v) => v.id)).toEqual([]);
      await checkout.getByText("Confirmer la simulation").click();
      await expect(
        checkout.getByRole("heading", { name: "Confirmation envoyée" }),
      ).toBeVisible();
      await checkout.close();

      if (process.env.CAPTURE)
        await page.screenshot({
          path: process.env.CAPTURE + "/dashboard-" + width + ".png",
        });
      await page
        .getByRole("button", { name: /^Rembourser/ })
        .click({ timeout: 12000 });
      await expect(page.locator(".drawer article h2")).toContainText(
        "Remboursement",
        {
          timeout: 12000,
        },
      );
      await expect(page.locator(".timeline")).toContainText("Réussie", {
        timeout: 12000,
      });
      await expect(page.locator(".timeline")).toContainText("Livré", {
        timeout: 12000,
      });
      for (const viewport of [320, 375, 768, 1024, 1440]) {
        await page.setViewportSize({ width: viewport, height: 900 });
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
      }
      expect(errors).toEqual([]);
    },
  );
}
test("manual authorization, partial capture, cancellation and activity", async ({
  page,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.goto("/");
  await page
    .locator("input[name=password]")
    .fill(process.env.DASHBOARD_PASSWORD);
  await button("Se connecter").click();
  await expect(page.locator(".chart")).toBeVisible({ timeout: 12000 });
  await button("Nouvelle opération").click();
  await page.locator("select[name=capture]").selectOption("manual");
  await page.locator("select[name=scenario]").selectOption("normal");
  await page.getByRole("button", { name: /^Lancer la simulation/ }).click();
  await expect(page.getByRole("button", { name: /^Capturer/ })).toBeVisible({
    timeout: 12000,
  });
  const id = await page.locator(".drawer .code").innerText();
  await page.locator(".drawer input[name=amount]").fill("1500");
  await page.getByRole("button", { name: /^Capturer/ }).click();
  await expect(page.locator(".drawer .timeline")).toContainText("Réussie", {
    timeout: 12000,
  });
  await button("Fermer").click();
  await page.keyboard.press("Control+k");
  const finder = page.getByRole("combobox", {
    name: "Section ou identifiant de transaction",
  });
  await finder.fill(id);
  await finder.press("Enter");
  await page.locator(".payments tbody td:nth-child(2) button").first().click();
  await expect(page.locator(".drawer input[name=amount]")).toHaveAttribute(
    "max",
    "3400",
  );
  await page.locator(".drawer select").selectOption("cancel");
  await page.getByRole("button", { name: /^Annuler le solde/ }).click();
  await expect(page.locator(".drawer .timeline")).toContainText("Réussie", {
    timeout: 12000,
  });
  await button("Fermer").click();
  await button("Activité").click();
  await page.getByLabel("Livraison", { exact: true }).selectOption("delivered");
  await expect(page.locator(".activity tbody tr").first()).toContainText(
    "Livré",
  );
  for (const width of [1440, 375, 320]) {
    await page.setViewportSize({ width, height: 900 });
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
  }
  await page.getByRole("tab", { name: "Rapprochement" }).click();
  await expect(
    page.getByText("30 derniers écarts", { exact: false }),
  ).toBeVisible();
});
