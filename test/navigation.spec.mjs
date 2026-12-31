import { test, expect } from "@playwright/test";

test.use({ reducedMotion: "reduce" });
test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await page
    .locator("input[name=password]")
    .fill(process.env.DASHBOARD_PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.locator(".chart")).toBeVisible({ timeout: 12000 });
});

test("keyboard shortcuts, ledger state and restored focus", async ({
  page,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Réduire la barre latérale").click();
  await button("Développer la barre latérale").click();
  const search = page.locator(".searchKey");
  await search.focus();
  await page.keyboard.press("Control+k");
  const input = page.getByRole("combobox", {
    name: "Section ou identifiant de transaction",
  });
  await expect(input).toBeFocused();
  await input.press("Escape");
  await expect(search).toBeFocused();
  await button("Paiements").click();
  const state = page.getByLabel("Statut", { exact: true });
  await state.selectOption("succeeded");
  await button("Colonnes et densité").click();
  await page.getByRole("menuitemcheckbox", { name: "Vue compacte" }).click();
  await expect(page.locator(".payments table")).toHaveAttribute(
    "data-density",
    "compact",
  );
  const row = page.locator(".identifier").first();
  await row.focus();
  const y = await page.evaluate(() => window.scrollY);
  await row.press("Enter");
  await expect(page.locator(".drawer .code")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(row).toBeFocused();
  await expect(state).toHaveValue("succeeded");
  expect(await page.evaluate(() => window.scrollY)).toEqual(y);
  await page
    .getByLabel("Rechercher par ID")
    .fill("00000000-0000-0000-0000-000000000000");
  await expect(page.getByText("Aucun résultat", { exact: true })).toBeVisible();
  await button("Effacer les filtres").first().click();
  await expect(row).toBeVisible();
});

test("resume setup, inspect delivery and check environment boundaries", async ({
  page,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.locator(".guideLink").click();
  await button("Localiser la clé de test").click();
  await expect(page.locator("pre").first()).toContainText("$API_KEY");
  await page.reload();
  await expect(page.locator(".guideLink small")).toHaveText("2/4");
  await button("Voir les livraisons").click();
  await page.locator(".eventLink").first().click();
  await page.getByText("Corps de la requête").click();
  await expect(page.getByRole("dialog").locator("pre")).toContainText("id");
  await page.getByText("Réponse HTTP").click();
  await expect(page.getByText("Information indisponible.")).toBeVisible();
  await page.keyboard.press("Escape");
  await button("Sandbox").click();
  await page.getByRole("menuitem", { name: "Prérequis de production" }).click();
  await expect(page.getByText("Désactivée par le serveur")).toBeVisible();
  await page.locator(".user").click();
  await page.getByRole("menuitem", { name: "English" }).click();
  await expect(page.getByText("Disabled by the server")).toBeVisible();
  await button("Payments").click();
  await expect(page.getByRole("tab", { name: "Refunds" })).toBeVisible();
});

test("draft survival, invalid JSON and currency override preview", async ({
  page,
}) => {
  const button = (name) => page.getByRole("button", { name, exact: true });
  await button("Routage").click();
  await page.getByText("Configuration JSON").click();
  const editor = page.getByLabel("JSON", { exact: true });
  const source = await editor.inputValue();
  await editor.fill("{");
  await button("Importer").click();
  await expect(page.locator("main").getByRole("alert")).toContainText(
    "format JSON",
  );
  await expect(button("Publier la règle")).toBeDisabled();
  await button("Paiements").click();
  await button("Routage").click();
  await expect(editor).toHaveValue("{");
  await editor.fill(JSON.stringify(JSON.parse(source)));
  await button("Importer").click();
  await expect(page.getByRole("status")).toContainText("Importé");
  await page
    .locator("summary")
    .filter({ hasText: "Priorités par devise" })
    .click();
  await button("Ajouter une priorité").click();
  await page.getByLabel("Priorité pour EUR").selectOption("boreal");
  await button("Simuler").click();
  await expect(page.getByRole("status")).toContainText(/^boreal/);
});

test("responsive filter panel and ledger across five viewport widths", async ({
  page,
}) => {
  await page.getByRole("button", { name: "Paiements", exact: true }).click();
  const toggle = page.getByRole("button", { name: /^Filtres/ });
  const provider = page.getByLabel("PSP", { exact: true });
  const status = page.getByLabel("Statut", { exact: true });
  for (const width of [320, 375, 768, 1024, 1440]) {
    await page.setViewportSize({ width, height: 860 });
    if (width <= 760) {
      await expect(provider).toBeHidden();
      await toggle.click();
      await expect(provider).toBeVisible();
      const sizes = await page
        .locator(".criteria select")
        .evaluateAll((els) =>
          els.map((el) => el.getBoundingClientRect().width),
        );
      expect(Math.min(...sizes)).toBeGreaterThanOrEqual(136);
      await status.selectOption("succeeded");
      await toggle.click();
      await expect(page.locator(".activeCriteria")).toContainText("Réussie");
    }
    await expect(page.locator("tbody tr").first()).toBeVisible();
    await expect(status).toHaveValue("succeeded");
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
  }
  await page.locator("tbody [role=checkbox]").first().click();
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Exporter (1)", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("payrako-payments.csv");
});

test("inspect the processor sample and follow an incident shortcut", async ({
  page,
  request,
}) => {
  const response = await request.get(
    "http://127.0.0.1:" +
      Number(process.env.PAYRAKO_TEST_API_PORT || 4600) +
      "/v1/capabilities",
    {
      headers: { Authorization: "Bearer " + process.env.API_KEY },
    },
  );
  expect(response.ok()).toBe(true);
  const processors = Object.entries(await response.json())
    .filter(([, capabilities]) =>
      Object.values(capabilities).some(
        (state) => state === "simulated" || state === "sandbox",
      ),
    )
    .map(([name]) => name);
  expect(processors).toEqual(expect.arrayContaining(["atlas", "boreal"]));
  const button = (name) => page.getByRole("button", { name, exact: true });
  await expect(page.locator(".activeAccounts")).toContainText("PSP actifs");
  await expect(page.locator(".p-columns button")).toHaveCount(5);
  const health = page.locator(".healthList button");
  await expect(health).toHaveCount(processors.length);
  for (const id of processors) {
    await expect(health.locator('[data-provider="' + id + '"]')).toHaveCount(1);
  }
  const bucket = page.locator(".p-columns button").first();
  await bucket.focus();
  await expect(page.locator(".p-column-tip")).toBeVisible();
  await bucket.press("Escape");
  await expect(page.locator(".p-column-tip")).toBeHidden();
  await expect(
    page.locator(".eventFeed .p-timeline button").first(),
  ).toBeVisible();
  await page.locator(".chartFoot button").click();
  await expect(page.locator(".plot h2")).toContainText("Échecs");
  await button("Analyses").click();
  await expect(page.locator(".p-ring")).toBeVisible();
  const bars = page.locator(".performance .p-bars > div");
  await expect(bars).toHaveCount(processors.length);
  const labels = await bars.locator("span").allTextContents();
  expect(
    labels
      .map((label) =>
        label.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase(),
      )
      .sort(),
  ).toEqual(processors.sort());
  await expect(page.locator(".performance")).toContainText(
    "50 dernières opérations",
  );
  await button("Activité").click();
  const delivery = page.getByLabel("Livraison", { exact: true });
  await delivery.selectOption("delivered");
  await expect(delivery).toHaveValue("delivered");
  await button("Notifications").click();
  await page.getByRole("menuitem", { name: /Webhooks en échec/ }).click();
  await expect(page.getByLabel("Livraison", { exact: true })).toHaveValue(
    "dead",
  );
  await button("Documentation").click();
  await expect(page.locator("pre").first()).toContainText("$API_KEY");
});

test("switch summary periods, inspect a payment and detect offline mode", async ({
  page,
  context,
}) => {
  const period = page.getByLabel("Période", { exact: true });
  await period.selectOption("14");
  await expect(page.locator(".p-columns button")).toHaveCount(7);
  await page.locator(".rate .metricChoice").click();
  await expect(page.locator(".grouped h2")).toHaveText("Taux de réussite");
  const menu = page.getByRole("button", { name: "Orchestration", exact: true });
  await menu.click();
  await expect(page.locator(".subLinks")).toHaveCount(0);
  await menu.click();
  await expect(page.locator(".subLinks")).toBeVisible();
  const lookup = page.getByRole("searchbox", {
    name: "Rechercher par identifiant",
  });
  await lookup.fill("incorrect");
  await expect(page.locator(".historyCard [role=alert]")).toBeVisible();
  await lookup.fill("");
  await page.locator(".historyCard .rowBtn").first().click();
  await expect(page.locator(".drawer article")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator(".drawer article")).toHaveCount(0);
  await context.setOffline(true);
  await expect(
    page.getByText(
      /^Vous êtes hors ligne\. Les données peuvent être obsolètes\./,
    ),
  ).toBeVisible();
  await context.setOffline(false);
  await expect(
    page.getByText(
      /^Vous êtes hors ligne\. Les données peuvent être obsolètes\./,
    ),
  ).toHaveCount(0);
});
