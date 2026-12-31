import { test, expect } from "@playwright/test";
import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { waitForVisualReady } from "./visual-ready.mjs";

const checkout =
  "http://127.0.0.1:" + Number(process.env.PAYRAKO_TEST_CHECKOUT_PORT || 4602);
const button = (page, name) => page.getByRole("button", { name, exact: true });
async function switchTo(page, lang) {
  await button(page, lang === "fr" ? "Français" : "English").click();
  await expect(page.locator("html")).toHaveAttribute("lang", lang);
}
async function checkScreen(page, name) {
  await waitForVisualReady(page);
  const { violations } = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
    .analyze();
  expect(violations.map((v) => [v.id, v.nodes[0].target])).toEqual([]);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  if (process.env.PAYRAKO_ACCESS_CAPTURE)
    await page.screenshot({
      path: process.env.PAYRAKO_ACCESS_CAPTURE + "/" + name + ".png",
      fullPage: true,
    });
}

test("switching languages preserves sign-in inputs, errors and recovery context", async ({
  page,
}) => {
  await page.goto("/");
  const email = page.locator("input[name=email]");
  const password = page.locator("input[name=password]");
  const address = "demo-" + randomUUID() + "@example.org";
  const input = randomUUID();
  await email.fill(address);
  await password.fill(input);
  await switchTo(page, "en");
  await expect(
    page.getByRole("heading", { name: "Merchant console" }),
  ).toBeVisible();
  await expect(email).toHaveValue(address);
  await expect(password).toHaveValue(input);
  await button(page, "Sign in").click();
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Check your email address and password",
  );
  await switchTo(page, "fr");
  await expect(page.getByRole("main").getByRole("alert")).toContainText(
    "Vérifiez votre adresse e-mail et votre mot de passe",
  );
  await expect(email).toHaveValue(address);
  await button(page, "Mot de passe oublié ?").click();
  await switchTo(page, "en");
  await expect(button(page, "Get a code")).toBeVisible();
  await expect(email).toHaveValue(address);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await checkScreen(page, "access-en");
  await page.setViewportSize({ width: 320, height: 860 });
  await checkScreen(page, "access-en-320");
  await switchTo(page, "fr");
  await checkScreen(page, "access-fr-320");
});

test("checkout honors the merchant language and preserves status across language changes", async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 850 });
  const intents = [];
  await page.route("**/pay/session", (route) => {
    intents.push(route.request().headers()["x-payrako-intent"]);
    return route.fulfill({
      json: {
        environment: "live",
        amount: 840,
        currency: "EUR",
        reference: "CMD-2405",
        status: "unknown",
        expiresAt: new Date(Date.now() + 600000).toISOString(),
        brand: {
          name: "Atelier Horizon",
          locale: "en",
          logo: null,
          accent: "#96e465",
          theme: "light",
          methods: ["hosted"],
        },
      },
    });
  });
  await page.goto(
    checkout + "/pay#cs_live_" + randomUUID() + "." + "x".repeat(43),
  );
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("status")).toContainText(
    "Check its status before trying again",
  );
  await expect(page.locator("button[type=submit]")).toHaveCount(0);
  await checkScreen(page, "unknown-en");
  await switchTo(page, "fr");
  await expect(page.getByRole("status")).toContainText(
    "Vérifiez son statut avant toute nouvelle tentative",
  );
  await expect(button(page, "Actualiser le statut")).toBeVisible();
  await checkScreen(page, "unknown-fr");
  await page.reload();
  await expect(button(page, "Actualiser le statut")).toBeVisible();
  expect(intents.length).toBeGreaterThanOrEqual(2);
  expect(new Set(intents)).toEqual(new Set(["view"]));
});

test("unconfirmed sandbox payments and expired links explain the next step in both languages", async ({
  page,
}) => {
  await page.goto(checkout + "/?status=unconfirmed");
  await expect(
    page.getByText(/Vérifiez le statut dans la console avant/),
  ).toBeVisible();
  await switchTo(page, "en");
  await expect(
    page.getByText(/Check the dashboard before trying/),
  ).toBeVisible();
  await page.goto(checkout + "/pay#sub_live_expired");
  await expect(
    page.getByRole("heading", { name: "Link unavailable or expired" }),
  ).toBeVisible();
  await switchTo(page, "fr");
  await expect(
    page.getByText(/demandez-en un nouveau au marchand/),
  ).toBeVisible();
  await expect(page.locator("button[type=submit]")).toHaveCount(0);
});

test("English sign-in carries into the sandbox dashboard, operation review and ledger", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 1050 });
  await page.goto("/");
  await switchTo(page, "en");
  await page
    .getByLabel("Password", { exact: true })
    .fill(process.env.DASHBOARD_PASSWORD);
  await button(page, "Sign in").click();
  await expect(page.locator(".chart")).toBeVisible({ timeout: 12000 });
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(
    page.getByRole("heading", { name: "Payment overview" }),
  ).toBeVisible();
  await expect(page.locator(".chart")).not.toContainText(/\b1 operations\b/);
  await expect(page.locator(".health")).not.toContainText(/\b0\/0\b/);
  await checkScreen(page, "overview-en");
  await button(page, "New operation").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Simulation only. No real charge.");
  await expect(
    dialog.getByRole("button", { name: /Run simulation/ }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await button(page, "Payments").click();
  await expect(page.getByRole("tab", { name: "All payments" })).toBeVisible();
  await expect(page.getByRole("tab", { name: "Refunds" })).toBeVisible();
  await page.locator(".user").click();
  await page.getByRole("menuitem", { name: "Français" }).click();
  await expect(page.getByRole("tab", { name: "Remboursements" })).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "fr");
});
