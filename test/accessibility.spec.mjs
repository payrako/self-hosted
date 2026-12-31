import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
test("accessible console, reports and filters", async ({ page }) => {
  test.setTimeout(90000);
  const issues = [];
  async function check(area) {
    // Sample the final foreground/background pair after the theme and overlay
    // animations settle. Ignore continuous spinners.
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(resolve));
      await Promise.allSettled(
        document
          .getAnimations()
          .filter((a) => Number.isFinite(a.effect?.getComputedTiming().endTime))
          .map((a) => a.finished),
      );
    });
    const result = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    for (const rule of result.violations)
      issues.push([
        area,
        rule.id,
        rule.nodes.length,
        rule.nodes[0].target,
        rule.nodes[0].failureSummary,
      ]);
  }
  await page.goto("/");
  await check("login");
  await page.locator("[name=password]").fill(process.env.DASHBOARD_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.locator(".chart")).toBeVisible({ timeout: 12000 });
  await check("overview");
  await page.getByLabel("Période", { exact: true }).selectOption("7");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("payrako-EUR.csv");
  await page.getByRole("button", { name: "Tout voir" }).click();
  await page.getByLabel("Statut", { exact: true }).selectOption("succeeded");
  await expect(page.locator("tbody tr").first()).toBeVisible();
  await check("history");
  await page.locator(".identifier").first().click();
  await expect(page.locator(".drawer article")).toBeVisible();
  await check("inspector");
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);
  if (process.env.CAPTURE)
    await page.screenshot({
      path: process.env.CAPTURE + "/payments.png",
      fullPage: true,
    });
  await page.getByRole("button", { name: "Routage", exact: true }).click();
  await expect(page.locator(".flow")).toBeVisible();
  await check("routing");
  await page.getByRole("button", { name: "Connecteurs", exact: true }).click();
  await expect(page.getByText(/^boreal$/i)).toBeVisible();
  await check("connectors");
  await page.getByRole("button", { name: "Activité", exact: true }).click();
  await expect(page.locator(".activity")).toBeVisible();
  await check("activity");
  await page.getByRole("tab", { name: "Rapprochement" }).click();
  await expect(
    page.getByText("30 derniers écarts", { exact: false }),
  ).toBeVisible();
  await check("reviews");
  for (const [hash, selector] of Object.entries({
    analytics: ".daily tbody tr",
    developers: "pre",
    settings: ".p-facts",
    guide: ".step",
    overview: ".chart svg",
  })) {
    await page.goto("/#" + hash);
    await page.locator(selector).first().waitFor();
    await check(hash);
  }
  await page.getByRole("button", { name: "Thème sombre" }).click();
  await check("dark");
  await page.getByRole("button", { name: "Nouvelle opération" }).click();
  await check("new operation");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Thème clair" }).click();
  await page.setViewportSize({ width: 375, height: 856 });
  await page.getByRole("button", { name: "Menu", exact: true }).click();
  await check("mobile menu");
  expect(issues).toEqual([]);
});
