import { waitForVisualReady } from "./visual-ready.mjs";
import { test, expect } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { createHmac, randomUUID } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import AxeBuilder from "@axe-core/playwright";

if (process.env.PAYRAKO_E2E_ACCESS === "1") {
  const testBase =
    "http://127.0.0.1:" +
    Number(process.env.PAYRAKO_TEST_DASHBOARD_PORT || 4601);
  const password = randomUUID() + "-sandbox";
  const example = () => "sandbox-" + randomUUID().slice(0, 12) + "@example.org";
  const button = (page, name) =>
    page.getByRole("button", { name, exact: true });
  const tab = (page, name) => page.getByRole("tab", { name, exact: true });
  const input = (page, name) => page.locator("input[name=" + name + "]");
  const submit = (page) => page.locator('[role=dialog] button[type="submit"]');
  const code = (email) =>
    execFileSync(
      "docker",
      [
        "compose",
        "exec",
        "-T",
        "api",
        "node",
        "dist/bootstrap/mailbox.js",
        email,
      ],
      { encoding: "utf8" },
    ).trim();
  async function register(page, email, name) {
    await page.goto(testBase);
    await button(page, "Créer un compte").click();
    await input(page, "email").fill(email);
    await button(page, "Recevoir un code").click();
    await expect(input(page, "code")).toBeVisible();
    await input(page, "code").fill(code(email));
    await input(page, "password").fill(password);
    await input(page, "name").fill(name);
    await button(page, "Créer mon compte").click();
    await expect(button(page, "Créer mon espace")).toBeVisible({
      timeout: 10000,
    });
  }
  const capture = async (page, name) => {
    await waitForVisualReady(page);
    const violations = (
      await new AxeBuilder({ page })
        .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
        .analyze()
    ).violations;
    expect
      .soft(
        violations.map((v) => [
          v.id,
          v.nodes[0].target,
          v.nodes[0].failureSummary,
        ]),
        name,
      )
      .toEqual([]);
    expect
      .soft(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        name,
      )
      .toBe(true);
    if (process.env.PAYRAKO_ACCESS_CAPTURE)
      await page.screenshot({
        path: process.env.PAYRAKO_ACCESS_CAPTURE + "/" + name + ".png",
        fullPage: !name.startsWith("credit-confirm") && name !== "credit-later",
      });
  };
  test("individual sign-in, second factor and password recovery", async ({
    page,
  }) => {
    test.setTimeout(80000);
    await page.goto(testBase);
    await capture(page, "login");
    const email = example();
    await register(page, email, "Camille Laurent");
    await capture(page, "welcome");
    await input(page, "organizationName").fill("Atelier Horizon");
    await input(page, "merchantName").fill("Boutique Plateau");
    await button(page, "English").click();
    await expect(button(page, "Create workspace")).toBeVisible();
    await expect(input(page, "merchantName")).toHaveValue("Boutique Plateau");
    await expect(input(page, "organizationName")).toHaveValue(
      "Atelier Horizon",
    );
    await button(page, "Français").click();
    await button(page, "Créer mon espace").click();
    await expect(page.locator(".scope")).toContainText("Boutique Plateau");
    await button(page, "Paramètres").click();
    await tab(page, "Sécurité").click();
    await capture(page, "security");
    await button(page, "Activer la double authentification").click();
    await input(page, "password").fill(password);
    await submit(page).click();
    const shared = await page.locator("[role=dialog] code").textContent();
    await input(page, "code").fill(
      new TOTP({ secret: Secret.fromBase32(shared) }).generate(),
    );
    await submit(page).click();
    await expect(button(page, "J’ai enregistré mes codes")).toBeVisible();
    const codes = await page.locator("[role=dialog] code").allTextContents();
    expect(codes.length).toBe(8);
    await button(page, "J’ai enregistré mes codes").click();
    await expect(button(page, "Désactiver")).toBeVisible();
    await page.locator(".user").click();
    await page.getByRole("menuitem", { name: "Déconnexion" }).click();
    await input(page, "email").fill(email);
    await input(page, "password").fill(password);
    await button(page, "Se connecter").click();
    await input(page, "factor").fill(codes[0]);
    await button(page, "Se connecter").click();
    await expect(page.locator(".scope")).toContainText("Atelier Horizon");
    await page.locator(".user").click();
    await page.getByRole("menuitem", { name: "Déconnexion" }).click();
    await button(page, "Mot de passe oublié ?").click();
    await input(page, "email").fill(email);
    await button(page, "Recevoir un code").click();
    await expect(input(page, "code")).toBeVisible();
    await input(page, "code").fill(code(email));
    await input(page, "password").fill(password + "reset");
    await button(page, "Réinitialiser le mot de passe").click();
    await input(page, "factor").fill(codes[1]);
    await button(page, "Réinitialiser le mot de passe").click();
    await expect(page.getByText(/Mot de passe mis à jour/)).toBeVisible();
  });
  test("merchant switching, limited invitations, responsive access and revocation", async ({
    page,
    browser,
  }) => {
    test.setTimeout(85000);
    const guest = await browser.newPage({
      viewport: { width: 375, height: 812 },
    });
    const email = example();
    await register(page, example(), "Camille Laurent");
    await input(page, "organizationName").fill("Atelier Horizon");
    await input(page, "merchantName").fill("Boutique Plateau");
    await button(page, "English").click();
    await expect(button(page, "Create workspace")).toBeVisible();
    await expect(input(page, "merchantName")).toHaveValue("Boutique Plateau");
    await expect(input(page, "organizationName")).toHaveValue(
      "Atelier Horizon",
    );
    await button(page, "Français").click();
    await button(page, "Créer mon espace").click();
    await expect(page.locator(".scope")).toContainText("Boutique Plateau");
    await button(page, "Paramètres").click();
    await tab(page, "Marchands").click();
    await button(page, "Nouveau marchand").click();
    await input(page, "merchantName").fill("Maison Riviera");
    await submit(page).click();
    await expect(page.locator(".scope")).toContainText("Maison Riviera");
    await button(page, "Paramètres").click();
    await tab(page, "Marchands").click();
    await capture(page, "merchants");
    await page.locator(".scope").click();
    await page.getByRole("menuitem", { name: /Boutique Plateau/ }).click();
    await expect(page.locator(".scope")).toContainText("Boutique Plateau");
    await button(page, "Paramètres").click();
    await tab(page, "Équipe").click();
    await button(page, "Inviter un membre").click();
    await input(page, "email").fill(email);
    await input(page, "password").fill(password);
    await submit(page).click();
    await expect(page.getByText(email)).toBeVisible();
    await register(guest, email, "Morgan Martin");
    await button(guest, "Accepter l’invitation").click();
    await expect(guest.locator(".user")).toBeVisible();
    await guest.getByRole("button", { name: "Menu", exact: true }).click();
    await expect(guest.locator("[role=dialog] .scope")).toContainText(
      "Boutique Plateau",
    );
    await guest.keyboard.press("Escape");
    await expect(guest.locator(".addPayment")).toBeDisabled();
    await guest.locator(".bar .p-env").click();
    await guest
      .getByRole("menuitem", { name: "Prérequis de production" })
      .click();
    await expect(guest.getByRole("dialog")).toContainText(
      "Seuls les propriétaires et les administrateurs",
    );
    await expect(button(guest, "Ouvrir la production")).toHaveCount(0);
    await guest.keyboard.press("Escape");
    await expect(page.getByText("Invitations en attente")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Morgan Martin")).toBeVisible();
    await capture(page, "team");
    for (const width of [320, 768, 1024, 1440]) {
      await page.setViewportSize({ width, height: 900 });
      await capture(page, "team-" + width);
    }
    await button(page, "Retirer Morgan Martin").click();
    await input(page, "password").fill(password);
    await submit(page).click();
    await expect(page.getByText("Morgan Martin")).toHaveCount(0);
    await guest.reload();
    await expect(button(guest, "Créer mon espace")).toBeVisible();
    await guest.close();
  });

  if (process.env.PAYRAKO_E2E_CREDENTIALS === "1") {
    const setup = async (page) => {
      await register(page, example(), "Alex Deschamps");
      await input(page, "organizationName").fill("Atelier Horizon");
      await input(page, "merchantName").fill("Boutique Plateau");
      await button(page, "Créer mon espace").click();
      await button(page, "Développeurs").click();
      await expect(button(page, "Créer une clé")).toBeVisible();
    };
    const confirm = async (page) => {
      await input(page, "password").fill(password);
      await submit(page).click();
    };
    if (process.env.PAYRAKO_E2E_NO_PRODUCTION === "1") {
      test("a sandbox-only installation cannot switch even for an owner", async ({
        page,
      }) => {
        await setup(page);
        await page.locator(".bar .p-env").click();
        await page
          .getByRole("menuitem", { name: "Prérequis de production" })
          .click();
        await expect(page.getByRole("dialog")).toContainText(
          "désactivée sur cette installation",
        );
        await expect(button(page, "Ouvrir la production")).toHaveCount(0);
        await page.keyboard.press("Escape");
        await page.goto(testBase + "/#developers?status=live");
        await expect(button(page, "Créer une clé")).toBeVisible();
        await expect(page.locator(".livePanel")).toHaveCount(0);
      });
    }
    if (process.env.PAYRAKO_E2E_LIVE === "fixture") {
      async function switchMode(page, mode) {
        const label = mode === "production" ? "Production" : "Sandbox";
        await page.locator(".bar .p-env").click();
        await page.getByRole("menuitem", { name: label, exact: true }).click();
        await button(
          page,
          mode === "production" ? "Ouvrir la production" : "Ouvrir la Sandbox",
        ).click();
        await expect(page.locator(".bar .p-env")).toHaveAttribute(
          "data-environment",
          mode,
          { timeout: 10000 },
        );
      }

      test("merchant environments isolate sessions, stale tabs, dashboards and deep links", async ({
        page,
        context,
      }) => {
        test.setTimeout(90000);
        await page.setViewportSize({ width: 1440, height: 960 });
        const errors = [];
        page.on("pageerror", (e) => errors.push(e.name));
        await setup(page);
        const other = await context.newPage();
        await other.goto(testBase);
        await expect(other.locator(".chart")).toBeVisible();
        const summaryStructure = (tab) =>
          tab
            .locator("main")
            .evaluate((root) =>
              [
                ...root.querySelectorAll(
                  ".mainMetrics, .metric, .addPayment, .paymentGrid, .plot, .health, .historyCard, .eventFeed, .watch",
                ),
              ].map((node) => [
                node.className,
                node.getBoundingClientRect().width,
              ]),
            );
        await expect(other.locator(".watch")).toBeVisible();
        const sandboxLayout = await summaryStructure(other);
        const navigation = (tab) => tab.locator("nav button").allTextContents();
        const sandboxPages = await navigation(other);
        const scope = await page
          .locator(".personalRoot")
          .evaluate((e) => ({ ...e.dataset }));
        const stale = {
          person: scope.person,
          merchant: scope.merchant,
          binding: {
            session: scope.session,
            environment: "sandbox",
            revision: 0,
          },
        };
        const access = () =>
          page.request.post(testBase + "/credentials/access", {
            headers: { Origin: testBase, "X-Payrako-Intent": "integration" },
            data: stale,
          });
        expect((await access()).status()).toBe(200);
        const wrong = await page.request.post(testBase + "/credentials/live", {
          headers: { Origin: testBase, "X-Payrako-Intent": "live-overview" },
          data: stale,
        });
        expect(wrong.status()).toBe(409);
        await page.goto(testBase + "/#developers?status=merchant");
        await expect(button(page, "Créer une clé")).toBeVisible();
        await expect(tab(page, "API réelle")).toHaveCount(0);
        await page.locator(".bar .p-env").click();
        await page
          .getByRole("menuitem", { name: "Production", exact: true })
          .click();
        await expect(page.getByRole("dialog")).toContainText(
          "Boutique Plateau",
        );
        await capture(page, "environment-confirm");
        await button(page, "Annuler").click();
        await expect(button(page, "Créer une clé")).toBeVisible();
        await switchMode(page, "production");
        await expect(button(page, "Créer une clé réelle")).toBeVisible();
        await expect(tab(page, "Clés API")).toHaveCount(0);
        expect((await access()).status()).toBe(409);
        await expect(button(other, "Actualiser la page")).toBeVisible();
        await button(other, "Actualiser la page").click();
        await expect(other.locator(".mainMetrics")).toBeVisible();
        await expect(other.locator(".watch")).toBeVisible();
        expect(await summaryStructure(other)).toEqual(sandboxLayout);
        expect(await navigation(other)).toEqual(sandboxPages);
        await other.close();
        await page.reload();
        await expect(page.locator(".bar .p-env")).toHaveText("Production");
        await button(page, "Vue d’ensemble").click();
        await expect(page.locator(".mainMetrics")).toBeVisible();
        await expect(page.locator(".addPayment")).toBeEnabled();
        await expect(page.locator(".historyCard")).toBeVisible();
        await expect(page.locator(".eventFeed")).toBeVisible();
        await expect(page.locator(".watch")).toBeVisible();
        await page.locator(".addPayment").click();
        await expect(page.getByRole("dialog")).toContainText("Argent réel");
        await page.keyboard.press("Escape");
        await page
          .getByRole("combobox", { name: "Devise des indicateurs" })
          .selectOption("EUR");
        await expect(page.locator(".displayAmount strong")).toContainText(
          "0,00",
        );
        for (const width of [1440, 375, 320]) {
          await page.setViewportSize({ width, height: 900 });
          await capture(page, "environment-production-" + width);
        }
        await page.locator(".user").click();
        await page.getByRole("menuitem", { name: "English" }).click();
        await expect(page.locator(".mainMetrics")).toContainText(
          "Gross volume",
        );
        await capture(page, "environment-english-320");
        await page.locator(".user").click();
        await page.getByRole("menuitem", { name: "Français" }).click();
        await expect(page.locator(".mainMetrics")).toContainText(
          "Volume encaissé",
        );
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Paramètres").click();
        await tab(page, "Marchands").click();
        await button(page, "Nouveau marchand").click();
        await input(page, "merchantName").fill("Marchand indépendant");
        await submit(page).click();
        await expect(page.locator(".scope")).toContainText(
          "Marchand indépendant",
        );
        await expect(page.locator(".bar .p-env")).toHaveText("Sandbox");
        await page.locator(".scope").click();
        await page.getByRole("menuitem", { name: /Boutique Plateau/ }).click();
        await expect(page.locator(".bar .p-env")).toHaveText("Production");
        await switchMode(page, "sandbox");
        await expect(page.locator(".chart")).toBeVisible();
        expect((await access()).status()).toBe(409);
        expect(errors).toEqual([]);
      });
      async function enableFactor(page) {
        await button(page, "Activer la double authentification").click();
        await button(page, "Activer la double authentification").click();
        await confirm(page);
        const shared = await page.locator("[role=dialog] code").textContent();
        const otp = new TOTP({ secret: Secret.fromBase32(shared) });
        let lastStep = otp.counter();
        await input(page, "code").fill(otp.generate());
        await submit(page).click();
        await expect(button(page, "J’ai enregistré mes codes")).toBeVisible();
        const recovery = await page
          .locator("[role=dialog] code")
          .allTextContents();
        // Confirm that the refreshed session is on Security before navigating.
        await button(page, "J’ai enregistré mes codes").click();
        await expect(
          button(page, "Renouveler les codes de secours"),
        ).toBeVisible();
        await switchMode(page, "production");
        await expect(
          button(page, "Renouveler les codes de secours"),
        ).toBeVisible();
        const act = async (consent = true) => {
          if (!recovery.length) {
            await expect
              .poll(() => otp.counter(), { timeout: 32000 })
              .toBeGreaterThan(lastStep);
            lastStep = otp.counter();
          }
          await input(page, "code").fill(recovery.shift() ?? otp.generate());
          if (consent) await input(page, "consent").check();
          await confirm(page);
        };
        return act;
      }
      test("production checkout: merchant theme, isolated session, keyboard consent and Jèko receipt", async ({
        page,
        request,
        context,
      }) => {
        test.setTimeout(105000);
        const checkout =
          "http://127.0.0.1:" +
          Number(process.env.PAYRAKO_TEST_CHECKOUT_PORT || 4602);
        page.setDefaultTimeout(8500);
        await page.setViewportSize({ width: 1440, height: 1060 });
        await setup(page);
        await switchMode(page, "production");
        await tab(page, "Coffre PSP").click();
        await page.getByRole("button", { name: /Jèko · Argent réel/ }).click();
        const hookKey = randomUUID();
        await button(page, "Connecter Jèko").click();
        await input(page, "apiKeyId").fill("fixture-id");
        await input(page, "apiKey").fill("fixture-only");
        await submit(page).click();
        await input(page, "successUrl").fill("https://shop.example/merci");
        await input(page, "errorUrl").fill("https://shop.example/erreur");
        await input(page, "webhookSecret").fill(hookKey);
        await confirm(page);
        await expect(page.locator(".liveStore")).toContainText(
          "Atelier Plateau",
        );
        await button(page, "Développeurs").click();
        await tab(page, "Coffre PSP").click();
        await button(page, "Routage réel").click();
        await button(page, "Connecter Stripe").click();
        await button(page, "Connecter Stripe").click();
        await input(page, "apiKey").fill(
          "rk_live_" + randomUUID().replaceAll("-", ""),
        );
        await submit(page).click();
        await input(page, "successUrl").fill("https://shop.example/merci");
        await input(page, "errorUrl").fill("https://shop.example/annuler");
        await confirm(page);
        await expect(page.locator(".liveStore")).toContainText(
          "AtelierHorizon",
        );
        await button(page, "Coffre PSP").click();
        await button(page, "Routage réel").click();
        await page.getByRole("switch", { name: "Activer le routage" }).click();
        await button(page, "Publier la règle").click();
        await confirm(page);
        await expect(button(page, "Créer un lien")).toBeEnabled();
        await button(page, "Développeurs").click();
        await tab(page, "Checkout").click();
        const act = await enableFactor(page);
        await button(page, "Développeurs").click();
        await tab(page, "Checkout").click();
        await input(page, "displayName").fill("Maison Ébène");
        await page.getByRole("button", { name: "#16bea7" }).click();
        await page.locator("select[name=theme]").selectOption("dark");
        await page
          .getByRole("switch", { name: "Accepter les nouvelles sessions" })
          .click();
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await capture(page, "studio-dark");
        await page.locator("select[name=theme]").selectOption("light");
        await page.getByRole("button", { name: "#96e465" }).click();
        const sample = await page
          .locator(".shopLogo .p-shop-mark")
          .screenshot();
        await input(page, "logo").setInputFiles({
          name: "store.png",
          mimeType: "image/png",
          buffer: sample,
        });
        await expect(page.locator(".shopPreview canvas")).toBeVisible();
        await button(page, "Publier le checkout").click();
        await act();
        await expect(
          page.getByText("Paramètres de la page de paiement enregistrés."),
        ).toBeVisible();
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await capture(page, "studio");
        await page.setViewportSize({ width: 375, height: 900 });
        await capture(page, "studio-mobile");
        await page.setViewportSize({ width: 1440, height: 1000 });
        await tab(page, "API réelle").click();
        await button(page, "Créer une clé réelle").click();
        await input(page, "name").fill("Server");
        await page.getByRole("switch", { name: "Encaissements" }).click();
        await act();
        await button(page, "Afficher la clé").click();
        const key = await page.locator(".secretDisplay code").textContent();
        await button(page, "J’ai sauvegardé ma clé").click();
        const issue = (reference, currency = "XOF") =>
          JSON.parse(
            execFileSync(
              "docker",
              [
                "compose",
                "exec",
                "-T",
                "live",
                "node",
                "-e",
                `
        const {key,reference,currency}=JSON.parse(require("node:fs").readFileSync(0,"utf8"))
        fetch("http://127.0.0.1:4603/v1/merchant/checkout-sessions",{method:"POST",
        headers:{Authorization:"Bearer "+key,"Idempotency-Key":reference,"Content-Type":"application/json"},
        body:JSON.stringify({amount:100,currency,reference})}).then(r=>r.text()).then(s=>process.stdout.write(s))`,
              ],
              {
                input: JSON.stringify({ key, reference, currency }),
                encoding: "utf8",
              },
            ),
          );
        const first = issue("BOUTIQUE-2026-01");
        expect(first.status).toBe("open");
        const customer = await context.newPage();
        const errors = [];
        customer.on("pageerror", (e) => errors.push(e.name));
        const unexpected = [];
        await customer.route("**/*", (route) => {
          const url = new URL(route.request().url());
          if (url.origin !== checkout || url.href.includes("cs_live_")) {
            unexpected.push(url.origin);
            return route.abort();
          }
          return route.continue();
        });
        const open = (link) =>
          customer.goto(checkout + "/pay" + new URL(link.url).hash);
        const doc = await open(first);
        expect(doc.headers()["content-security-policy"]).toContain(
          "script-src 'nonce-",
        );
        await expect(customer.locator(".p-shop-mark")).toHaveJSProperty(
          "tagName",
          "CANVAS",
        );
        await expect(
          customer.getByRole("heading", { name: "Finaliser le paiement" }),
        ).toBeVisible({ timeout: 8500 });
        expect(
          (
            await request.post(checkout + "/pay/session", {
              headers: {
                Origin: "https://wrong.example",
                "X-Payrako-Intent": "view",
              },
              data: {},
            })
          ).status(),
        ).toBe(403);
        for (const width of [1440, 1024, 768, 375, 320]) {
          await customer.setViewportSize({ width, height: 915 });
          await capture(customer, "payer-" + width);
        }
        await customer.setViewportSize({ width: 390, height: 900 });
        await button(customer, "English").click();
        await expect(customer.getByText("Complete payment")).toBeVisible();
        await expect(customer.locator("html")).toHaveAttribute("lang", "en");
        await capture(customer, "payer-en");
        await button(customer, "Français").click();
        const mtn = customer.getByRole("radio", { name: "MTN MoMo" });
        await mtn.focus();
        await customer.keyboard.press("Space");
        await expect(mtn).toBeChecked();
        await input(customer, "phone").fill("000");
        await input(customer, "consent").check();
        await customer.locator("button[type=submit]").click();
        await expect(input(customer, "phone")).toHaveAttribute(
          "aria-invalid",
          "true",
        );
        await button(customer, "English").click();
        await expect(
          customer.getByText(/Enter 10 digits without/),
        ).toBeVisible();
        await expect(input(customer, "phone")).toHaveValue("000");
        await expect(input(customer, "consent")).toBeChecked();
        await expect(mtn).toBeChecked();
        await button(customer, "Français").click();
        await input(customer, "phone").fill("07 00 00 00 00");
        await customer.locator("button[type=submit]").click();
        await expect(customer.getByText("Validation en attente")).toBeVisible();
        await capture(customer, "payer-pending");
        await customer.reload();
        await expect(customer.getByText("Validation en attente")).toBeVisible();
        await expect(customer.locator('button[type="submit"]')).toHaveCount(0);
        await tab(page, "Coffre PSP").click();
        await page.getByRole("button", { name: /Jèko · Argent réel/ }).click();
        await expect(page.locator(".liveReceipt")).toBeVisible();
        const path = await page
          .locator(".liveReference code")
          .filter({ hasText: "/hooks/live/" })
          .textContent();
        const storeId = await page.locator(".liveStore code").textContent();
        const refs = await page
          .locator(".liveReceipt .liveReference code")
          .allTextContents();
        const body = JSON.stringify({
          id: randomUUID(),
          status: "success",
          amount: { amount: 10000, currency: "XOF" },
          transactionType: "payment",
          paymentMethod: "mtn",
          storeId,
          transactionDetails: { id: refs[1], reference: refs[0] },
        });
        const result = await request.post(testBase + path, {
          headers: {
            "Content-Type": "application/json",
            "Jeko-Event": "TRANSACTION_COMPLETED",
            "Jeko-Signature": createHmac("sha256", hookKey)
              .update(body)
              .digest("hex"),
          },
          data: body,
        });
        expect(result.status()).toBe(200);
        await expect(
          customer.getByText("Paiement confirmé", { exact: true }),
        ).toBeVisible({ timeout: 13000 });
        await capture(customer, "payer-confirmed");
        const hosted = issue("BOUTIQUE-2026-03", "EUR");
        expect(hosted.status).toBe("open");
        await open(hosted);
        await expect(
          customer.getByText("Paiement en ligne", { exact: true }),
        ).toBeVisible();
        await expect(input(customer, "phone")).toHaveCount(0);
        await input(customer, "consent").check();
        await customer.locator("button[type=submit]").click();
        await expect(customer.locator(".payContinue")).toHaveAttribute(
          "href",
          /^https:\/\/checkout\.stripe\.com\/c\/pay\//,
        );
        await capture(customer, "payer-hosted");
        const second = issue("BOUTIQUE-2026-02");
        await button(page, "Développeurs").click();
        await tab(page, "Checkout").click();
        await expect(
          page.locator(".shopHistory").filter({ hasText: first.reference }),
        ).toContainText("Confirmé");
        await button(page, "Annuler le lien").click();
        await act();
        await expect(
          page.locator(".shopHistory").filter({ hasText: second.reference }),
        ).toContainText("Annulé");
        await open(second);
        await expect(
          customer.getByText("Lien indisponible ou expiré"),
        ).toBeVisible();
        expect(errors).toEqual([]);
        expect(unexpected).toEqual([]);
        await customer.close();
      });
      test("merchant payments API: production keys, MFA, documentation, review and revocation", async ({
        page,
        request,
      }) => {
        test.setTimeout(100000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        const openLive = () => tab(page, "API réelle").click();
        await openLive();
        const create = button(page, "Créer une clé réelle");
        await expect(create).toBeDisabled();
        await button(page, "Sécurité du compte").click();
        await button(page, "Activer la double authentification").click();
        await confirm(page);
        const shared = await page.locator("[role=dialog] code").textContent();
        await input(page, "code").fill(
          new TOTP({ secret: Secret.fromBase32(shared) }).generate(),
        );
        await submit(page).click();
        await expect(button(page, "J’ai enregistré mes codes")).toBeVisible();
        const recovery = await page
          .locator("[role=dialog] code")
          .allTextContents();
        await button(page, "J’ai enregistré mes codes").click();
        await expect(
          button(page, "Renouveler les codes de secours"),
        ).toBeVisible();
        await switchMode(page, "production");
        await button(page, "Développeurs").click();
        await openLive();
        await expect(create).toBeEnabled();
        await expect(
          page.getByText("Argent réel", { exact: true }),
        ).toBeVisible();
        const contract = await (
          await request.get(testBase + "/merchant.json")
        ).json();
        expect(contract.paths["/v1/merchant/payments"].post.operationId).toBe(
          "createPayment",
        );
        const act = async (accepted = true) => {
          await input(page, "code").fill(recovery.shift());
          if (accepted) await input(page, "consent").check();
          await confirm(page);
        };
        await button(page, "Gérer les limites").click();
        await input(page, "dailyLimit").fill("75");
        await capture(page, "merchant-limits");
        await act();
        await expect(page.locator(".merchantQuota")).toContainText("0 / 75");
        const issue = async () => {
          await act();
          const shown = page.locator(".secretDisplay code");
          await expect(shown).toBeVisible();
          expect((await shown.textContent()).includes("••")).toBe(true);
          await button(page, "Afficher la clé").click();
          const secret = await shown.textContent();
          expect(secret.startsWith("prk_live_")).toBe(true);
          await button(page, "J’ai sauvegardé ma clé").click();
          return secret;
        };
        const status = (secret) =>
          Number(
            execFileSync(
              "docker",
              [
                "compose",
                "exec",
                "-T",
                "live",
                "node",
                "-e",
                'const key=require("node:fs").readFileSync(0,"utf8");fetch("http://127.0.0.1:4603/v1/merchant/payments",{headers:{Authorization:"Bearer "+key}}).then(r=>console.log(r.status))',
              ],
              { input: secret, encoding: "utf8" },
            ).trim(),
          );
        await create.click();
        await input(page, "name").fill("Serveur boutique");
        await page.getByRole("switch", { name: "Encaissements" }).click();
        await capture(page, "merchant-issue");
        const key = await issue();
        expect(status(key)).toBe(200);
        await page.reload();
        await expect(button(page, "Modifier Serveur boutique")).toBeVisible();
        expect(
          await page.evaluate(
            (value) =>
              ![
                document.body.innerText,
                JSON.stringify(localStorage),
                JSON.stringify(sessionStorage),
              ].some((text) => text.includes(value)),
            key,
          ),
        ).toBe(true);
        await page
          .getByRole("combobox", { name: "Opération", exact: true })
          .selectOption("direct");
        await expect(page.locator("pre")).toContainText("payments.create");
        await capture(page, "merchant-live");
        await tab(page, "cURL").click();
        await expect(page.locator("pre")).toContainText("Idempotency-Key");
        await page.setViewportSize({ width: 390, height: 844 });
        await capture(page, "merchant-live-mobile");
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Modifier Serveur boutique").click();
        await page.getByRole("switch", { name: "Encaissements" }).click();
        await act();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await button(page, "Renouveler Serveur boutique").click();
        const next = await issue();
        expect(status(key)).toBe(401);
        expect(status(next)).toBe(200);
        await button(page, "Révoquer Serveur boutique").click();
        await act(false);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(status(next)).toBe(401);
        await switchMode(page, "sandbox");
        await tab(page, "Clés API").click();
        await expect(button(page, "Créer une clé")).toBeVisible();
        await expect(page.locator(".credentialKey")).toHaveCount(0);
      });
      async function assertLocalLogo(page, scope, brand) {
        const logo = page.locator(
          scope + ' .p-payment-logo[data-brand="' + brand + '"]',
        );
        await expect(logo).toBeVisible();
        await expect(logo).toHaveAttribute("aria-hidden", "true");
        expect(
          await logo.evaluate(async (el) => {
            const style = getComputedStyle(el);
            if (
              el.textContent ||
              style.borderRadius !== "50%" ||
              style.width !== style.height
            )
              return false;
            const src = style.backgroundImage.slice(5, -2);
            const url = new URL(src, location.origin);
            if (url.origin !== location.origin && url.protocol !== "data:")
              return false;
            const img = new Image();
            img.src = url.href;
            await img.decode();
            return img.naturalWidth > 0 && img.naturalHeight > 0;
          }),
        ).toBe(true);
      }
      test("smart routing reviews a live fallback, opens one Adyen link and restores a policy", async ({
        page,
      }) => {
        test.setTimeout(100000);
        expect(
          execFileSync(
            "docker",
            [
              "compose",
              "exec",
              "-T",
              "live",
              "node",
              "-p",
              "process.env.PAYRAKO_ENV",
            ],
            { encoding: "utf8" },
          ).trim(),
        ).toBe("live-fixture");
        const errors = [],
          external = [];
        page.on("pageerror", (err) => errors.push(err.name));
        page.setDefaultTimeout(10000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        await page.route("**/*", (route) => {
          const origin = new URL(route.request().url()).origin;
          if (origin === testBase) return route.continue();
          external.push(origin);
          return route.abort();
        });
        await tab(page, "Coffre PSP").click();
        await button(page, "Routage réel").click();
        await expect(page.locator(".routingPanel")).toContainText("Inactif");
        await expect(button(page, "Créer un lien")).toBeDisabled();
        await capture(page, "routing-empty");
        for (const provider of ["Stripe", "Adyen"]) {
          const stripe = provider === "Stripe";
          await button(page, "Connecter " + provider).click();
          await expect(page.locator(".routingPanel")).toHaveCount(0);
          await button(page, "Connecter " + provider).click();
          const key = randomUUID().replaceAll("-", "");
          if (!stripe) {
            await input(page, "merchantAccount").fill("AtelierHorizon");
            await input(page, "livePrefix").fill("0123456789abcdef-Atelier");
          }
          await input(page, "apiKey").fill(
            stripe ? "rk_live_" + key + "Offline" : key,
          );
          await submit(page).click();
          await input(page, "successUrl").fill("https://shop.example/merci");
          if (stripe)
            await input(page, "errorUrl").fill("https://shop.example/annuler");
          await confirm(page);
          await expect(page.locator(".liveStore")).toContainText(
            "AtelierHorizon",
          );
          await button(page, "Coffre PSP").click();
          await button(page, "Routage réel").click();
          await expect(
            page.locator(".routingPanel .routeAccount").first(),
          ).toBeVisible();
        }
        await button(page, "Répartition").click();
        await page
          .getByRole("spinbutton", { name: "Part · Stripe" })
          .fill("60");
        await expect(
          page.getByRole("alert").filter({ hasText: "100 %" }),
        ).toBeVisible();
        await page.getByRole("spinbutton", { name: "Part · Adyen" }).fill("40");
        await page.locator("select[name=firstEUR]").selectOption("stripe");
        await page.getByRole("switch", { name: "Activer le routage" }).click();
        await button(page, "Simuler").click();
        await expect(page.locator(".routeOutput li").first()).toContainText(
          "Stripe",
        );
        await expect(page.locator(".routeOutput li").last()).toContainText(
          "Adyen",
        );
        await capture(page, "routing-preview");
        await button(page, "Publier la règle").click();
        await confirm(page);
        await expect(button(page, "Créer un lien")).toBeEnabled();
        await button(page, "Créer un lien").click();
        const dialog = page.getByRole("dialog");
        await input(dialog, "orderId").fill("CMD-2026-1039");
        await input(dialog, "amount").fill("2,55");
        await submit(page).click();
        await expect(dialog.locator(".routePlan")).toContainText(
          "acct_AtelierHorizon",
        );
        await expect(dialog.locator(".liveReview")).toContainText("2,55");
        await capture(page, "routing-confirm");
        await input(dialog, "consent").check();
        await confirm(page);
        const trace = page.locator(".routeTrace");
        await expect(trace).toHaveCount(1);
        await expect(trace).toContainText("Bascule vers");
        await expect(trace).toContainText("Indisponible");
        await expect(trace).toContainText("En attente");
        await assertLocalLogo(page, ".routeSteps", "stripe");
        await assertLocalLogo(page, ".routeSteps", "adyen");
        await trace.locator("summary").click();
        await capture(page, "routing-journal");
        await button(page, "Thème sombre").click();
        await capture(page, "routing-dark");
        await button(page, "Thème clair").click();
        await page.setViewportSize({ width: 375, height: 844 });
        await capture(page, "routing-mobile");
        await button(page, "Voir chez Adyen").click();
        const receipt = page.locator(".liveReceipt");
        await expect(receipt).toHaveCount(1);
        await expect(receipt).toContainText("CMD-2026-1039");
        await expect(receipt.locator("a")).toHaveAttribute(
          "href",
          /^https:\/\/eu\.adyen\.link\/PL/,
        );
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Routage").click();
        await button(page, "Adaptatif").click();
        await button(page, "Publier la règle").click();
        await confirm(page);
        await button(page, "Reprendre v1").click();
        await expect(button(page, "Répartition")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await expect(button(page, "Créer un lien")).toBeDisabled();
        await button(page, "Annuler les modifications").click();
        await expect(button(page, "Adaptatif")).toHaveAttribute(
          "aria-pressed",
          "true",
        );
        await switchMode(page, "sandbox");
        await expect(page.locator(".routingPanel")).toHaveCount(0);
        expect(errors).toEqual([]);
        expect(external).toEqual([]);
      });
      for (const [provider, journey] of [
        ["Stripe", false],
        ["Adyen", false],
        ["Stripe", true],
        ["Stripe", "disputes"],
        ["Stripe", "subscriptions"],
        ["Stripe", "billing"],
        ["Stripe", "fiscal"],
        ["Stripe", "credit"],
      ]) {
        test(
          journey === "credit"
            ? "live credit refunds: confirm an invoice, refund automatically and settle another note"
            : journey === "fiscal"
              ? "live fiscal: tax rules, multiple lines, partial credit, matching customer documents"
              : journey === "billing"
                ? "live billing: catalog, private trial, invoice and PDF"
                : journey === "subscriptions"
                  ? "live subscriptions: merchant controls, checkout consent, signed payment and payer cancellation"
                  : journey === "disputes"
                    ? "live disputes: signed chargeback, step-up, evidence validation and one defense"
                    : journey
                      ? "live refunds: partial amount, full remainder, step-up and refund history"
                      : provider +
                        " hosted checkout from merchant vault, webhook, reconciliation and removal",
          async ({ page, request }) => {
            test.setTimeout(journey === "credit" ? 205000 : 95000);
            const name = execFileSync(
              "docker",
              [
                "compose",
                "exec",
                "-T",
                "live",
                "node",
                "-p",
                "process.env.PAYRAKO_ENV",
              ],
              { encoding: "utf8" },
            ).trim();
            expect(name).toBe("live-fixture");
            const id = provider.toLowerCase(),
              stripe = id === "stripe";
            const currency = stripe ? "EUR" : "USD";
            const prefix = "0123456789abcdef-Atelier";
            const merchant = "AtelierHorizon";
            const apiKey =
              (stripe ? "rk_live_" : "") + randomUUID().replaceAll("-", "");
            const secret =
              (stripe ? "whsec_" : "") +
              (randomUUID() + randomUUID()).replaceAll("-", "");
            const external = [],
              errors = [];
            page.on("pageerror", (e) => errors.push(e.name));
            page.setDefaultTimeout(10000);
            await page.setViewportSize({ width: 1440, height: 960 });
            await setup(page);
            await tab(page, "Coffre PSP").click();
            for (const brand of ["jeko", "stripe", "adyen"]) {
              if (
                brand !== "jeko" ||
                process.env.PAYRAKO_E2E_ACCESS_JEKO === "1"
              )
                await assertLocalLogo(page, ".providerRow", brand);
            }
            await switchMode(page, "production");
            await page.route("**/*", (route) => {
              if (new URL(route.request().url()).origin === testBase)
                return route.continue();
              external.push(new URL(route.request().url()).origin);
              return route.abort();
            });
            await tab(page, "Coffre PSP").click();
            await expect(page.locator(".liveEntry")).toHaveCount(3);
            for (const brand of ["jeko", "stripe", "adyen"]) {
              await assertLocalLogo(page, ".liveEntry", brand);
              await expect(page.locator(".providerRow")).toHaveCount(0);
            }
            await capture(page, id + "-vault");
            if (stripe) {
              await button(page, "Thème sombre").click();
              await expect(page.locator("html")).toHaveAttribute(
                "data-theme",
                "dark",
              );
              await capture(page, "vault-dark");
              await button(page, "Thème clair").click();
            }
            await page
              .getByRole("button", {
                name: new RegExp(provider + " · Argent réel"),
              })
              .click();
            await expect(button(page, "Connecter " + provider)).toBeVisible();
            await capture(page, id + "-start");
            async function bind(replace = false) {
              await button(
                page,
                replace ? "Remplacer les clés" : "Connecter " + provider,
              ).click();
              if (!replace) await capture(page, id + "-discover");
              if (!stripe) {
                await input(page, "merchantAccount").fill(merchant);
                await input(page, "livePrefix").fill(prefix);
              }
              await input(page, "apiKey").fill(apiKey);
              await submit(page).click();
              await input(page, "successUrl").fill(
                "https://shop.example/merci",
              );
              if (stripe)
                await input(page, "errorUrl").fill(
                  "https://shop.example/annuler",
                );
              if (!replace) await capture(page, id + "-config");
              await input(page, "webhookSecret").fill(secret);
              await confirm(page);
              await expect(page.getByRole("dialog")).toHaveCount(0);
              await expect(page.locator(".liveStore")).toContainText(merchant);
            }
            await bind();
            await button(page, "Vérifier l’accès").click();
            await confirm(page);
            await expect(
              page.getByText(
                "Accès au compte vérifié auprès de " + provider + ".",
              ),
            ).toBeVisible();
            await bind(true);
            await expect(
              page.getByText("Version 2", { exact: true }),
            ).toBeVisible();
            await page.reload();
            await button(page, "Nouvel encaissement").click();
            await expect(input(page, "phone")).toHaveCount(0);
            await input(page, "orderId").fill("CMD-2026-1048");
            await page.locator("select[name=currency]").selectOption(currency);
            await input(page, "amount").fill("2,555");
            await submit(page).click();
            await expect(
              page.getByText(/deux chiffres après la virgule/),
            ).toBeVisible();
            await input(page, "amount").fill(stripe ? "2,55" : "2.55");
            await submit(page).click();
            await expect(page.locator(".liveReview")).toContainText("2,55");
            await expect(page.locator(".liveReview")).toContainText(currency);
            await capture(page, id + "-review");
            await input(page, "consent").check();
            await confirm(page);
            const receipt = page.locator(".liveReceipt");
            await expect(receipt).toContainText("En attente");
            await expect(receipt.locator("a")).toHaveAttribute(
              "href",
              stripe
                ? /^https:\/\/checkout\.stripe\.com\/c\/pay\//
                : /^https:\/\/eu\.adyen\.link\//,
            );
            await capture(page, id + "-pending");
            for (const width of [320, 375, 768, 1024]) {
              await page.setViewportSize({ width, height: 920 });
              await capture(page, id + "-" + width);
            }
            const path = await page
              .locator(".liveReference code")
              .filter({ hasText: "/hooks/live/" })
              .textContent();
            expect(path).toMatch(new RegExp("/" + id + "$"));
            const account = await page.locator(".liveStore code").textContent();
            const [reference, requestId] = await receipt
              .locator(".liveReference code")
              .allTextContents();
            const headers = { "Content-Type": "application/json" };
            let data;
            if (stripe) {
              data = JSON.stringify(
                {
                  object: "event",
                  id: "evt_" + randomUUID(),
                  type: "checkout.session.completed",
                  livemode: true,
                  data: {
                    object: {
                      object: "checkout.session",
                      mode: "payment",
                      id: requestId,
                      client_reference_id: reference,
                      livemode: true,
                      amount_total: 255,
                      currency: "eur",
                      metadata: {
                        payrako_account: account,
                        payrako_attempt: requestId.replace(
                          /^cs_live_(.{8})(.{4})(.{4})(.{4})(.{12})$/,
                          "$1-$2-$3-$4-$5",
                        ),
                      },
                      payment_status: "paid",
                      status: "complete",
                    },
                  },
                },
                null,
                2,
              );
              const now = Math.floor(Date.now() / 1000);
              headers["Stripe-Signature"] =
                "t=" +
                now +
                ",v1=" +
                createHmac("sha256", secret)
                  .update(now + "." + data)
                  .digest("hex");
            } else {
              const pspReference = randomUUID();
              const hmacSignature = createHmac(
                "sha256",
                Buffer.from(secret, "hex"),
              )
                .update(
                  [
                    pspReference,
                    "",
                    merchant,
                    reference,
                    255,
                    currency,
                    "AUTHORISATION",
                    "true",
                  ].join(":"),
                )
                .digest("base64");
              data = JSON.stringify({
                live: "true",
                notificationItems: [
                  {
                    NotificationRequestItem: {
                      eventCode: "AUTHORISATION",
                      eventDate: new Date().toISOString(),
                      merchantAccountCode: merchant,
                      merchantReference: reference,
                      pspReference,
                      success: "true",
                      amount: { value: 255, currency },
                      additionalData: {
                        paymentLinkId: requestId,
                        hmacSignature,
                      },
                    },
                  },
                ],
              });
            }
            expect(
              (
                await request.post(testBase + path, {
                  headers,
                  data: data.replace(/: ?255\b/, ":256"),
                })
              ).status(),
            ).toBe(401);
            for (let i = 0; i < 2; i++)
              expect(
                (
                  await request.post(testBase + path, { headers, data })
                ).status(),
              ).toBe(200);
            await page.setViewportSize({ width: 1440, height: 960 });
            await expect(async () => {
              await button(page, "Actualiser " + provider).click();
              await expect(receipt).toContainText(
                stripe ? "Confirmé" : "Autorisé",
                { timeout: 850 },
              );
            }).toPass({ timeout: 8000 });
            await expect(receipt.locator("a")).toHaveCount(0);
            await capture(page, id + "-success");
            await button(page, "Rapprochement réel").click();
            await tab(page, "Contrôles").click();
            await expect(page.locator(".syncRow")).toContainText(
              "Suite au webhook",
            );
            await expect(page.locator(".syncRow")).toContainText(
              stripe ? "Confirmé" : "Autorisé",
            );
            if (stripe) await capture(page, "sync-checks");
            await tab(page, "Réceptions").click();
            await expect(page.locator(".syncRow")).toContainText(
              "Doublons · 1",
            );
            await page
              .locator(".syncEndpoint")
              .filter({ hasText: provider })
              .locator("summary")
              .click();
            await button(page, "Configurer " + provider).click();
            await expect(receipt).toContainText(
              stripe ? "Confirmé" : "Autorisé",
            );
            expect(
              await page.evaluate(
                (keys) =>
                  keys.some((key) =>
                    [
                      document.documentElement.innerHTML,
                      JSON.stringify(localStorage),
                      JSON.stringify(sessionStorage),
                    ].some((s) => s.includes(key)),
                  ),
                [secret, apiKey],
              ),
            ).toBe(false);
            if (
              journey === "subscriptions" ||
              journey === "billing" ||
              journey === "fiscal" ||
              journey === "credit"
            )
              await exerciseSubscriptions(page, request, {
                journey,
                path,
                secret,
                account,
              });
            else if (journey === "disputes")
              await exerciseDisputes(page, request, {
                path,
                secret,
                requestId,
              });
            else if (journey) {
              await exerciseRefunds(page);
            } else {
              await button(page, "Déconnecter").click();
              await confirm(page);
              await expect(button(page, "Connecter " + provider)).toBeVisible();
            }
            expect(external).toEqual([]);
            expect(errors).toEqual([]);
          },
        );
      }
      async function confirmInvoicePayment(
        payer,
        { request, path, secret, account },
        amount,
      ) {
        const dest = await payer
          .getByRole("link", { name: "Continuer le paiement" })
          .getAttribute("href");
        const requestId = new URL(dest).pathname.split("/").at(-1);
        const reference = await payer.locator(".subReceipt code").textContent();
        const attempt = requestId.replace(
          /^cs_live_(.{8})(.{4})(.{4})(.{4})(.{12})$/,
          "$1-$2-$3-$4-$5",
        );
        const data = JSON.stringify({
          object: "event",
          id: "evt_" + randomUUID(),
          livemode: true,
          type: "checkout.session.completed",
          data: {
            object: {
              object: "checkout.session",
              id: requestId,
              mode: "payment",
              client_reference_id: reference,
              livemode: true,
              amount_total: amount,
              currency: "eur",
              metadata: { payrako_account: account, payrako_attempt: attempt },
              payment_status: "paid",
              status: "complete",
            },
          },
        });
        const now = Math.floor(Date.now() / 1000);
        const headers = {
          "Content-Type": "application/json",
          "Stripe-Signature":
            "t=" +
            now +
            ",v1=" +
            createHmac("sha256", secret)
              .update(now + "." + data)
              .digest("hex"),
        };
        expect(
          (await request.post(testBase + path, { headers, data })).status(),
        ).toBe(200);
      }
      async function exerciseReconciliation(page, act) {
        // Older partial debit is in this payout. The second refund has not settled yet.
        const first = page.locator(".rfEvent").last();
        await first.locator("summary").click();
        const link = first.getByRole("link", { name: "Voir le rapprochement" });
        const hash = new URL(await link.getAttribute("href"), testBase).hash;
        const refund = new URLSearchParams(hash.split("?")[1]).get("search");
        expect(refund).toBeTruthy();
        const today = Date.now();
        const paidOn = new Date(today).toISOString().slice(0, 10);
        const bookedOn = new Date(today + 3 * 86400000)
          .toISOString()
          .slice(0, 10);
        const payment = await first
          .locator("details p")
          .filter({ hasText: "Paiement" })
          .locator("code")
          .textContent();
        await link.click();
        const trace = page.locator(".bankTrace");
        await expect(trace).toHaveCount(1);
        await expect(trace).toContainText("Débit non identifié");
        await expect(trace).toContainText(/3,00\sEUR/);
        const target = page.url();
        await tab(page, "Tarifs").click();
        await button(page, "Ajouter un tarif").click();
        await input(page, "effective").fill(paidOn);
        await input(page, "percent").fill("0");
        await act(false);
        await expect(page.locator(".bankForm")).toHaveCount(0);
        const submitFile = async (source, csv) => {
          await button(page, "Importer un relevé").click();
          await page.locator("select[name=source]").selectOption(source);
          await page.locator("textarea[name=csv]").fill(csv);
          await button(page, "Vérifier le relevé").click();
          await expect(page.locator(".bankPreview")).toContainText(/5,40\sEUR/);
          await act(false);
          await expect(page.locator(".bankForm")).toHaveCount(0);
          await page.goto(target);
          await page.reload();
          await expect(trace).toHaveCount(1);
        };
        await submitFile(
          "standard",
          "payout_id,paid_on,currency,transfer_reference,paid_amount,line_id,kind,payment_reference,gross,fee,net,refund_reference\n" +
            `PO-4071,${paidOn},EUR,TR-4071,5.40,L-1,payment,${payment},8.40,0,8.40,\nPO-4071,${paidOn},EUR,TR-4071,5.40,L-2,refund,${payment},-3.00,0,-3.00,${refund}`,
        );
        await expect(trace).toContainText("Versement à confirmer");
        await expect(trace).toContainText(/versement net de 5,40\sEUR/);
        await capture(page, "returns-waiting");
        const chooseLanguage = async (name) => {
          await page.locator(".user").click();
          await page.getByRole("menuitem", { name, exact: true }).click();
        };
        await chooseLanguage("English");
        await expect(trace).toContainText("Payout unconfirmed");
        await expect(trace).toContainText(/net payout of 5\.40\sEUR/);
        await expect(trace).toContainText("Confirmed by Stripe");
        await expect(button(page, "View payout")).toBeVisible();
        await capture(page, "returns-waiting-en");
        await chooseLanguage("Français");
        await expect(trace).toContainText("Versement à confirmer");
        await submitFile(
          "bank",
          `entry_id,booked_on,currency,amount,reference\nBANK-4071,${bookedOn},EUR,5.40,TR-4071`,
        );
        await expect(trace).toContainText("Rapproché");
        await expect(trace).toContainText(/5,40\sEUR/);
        await trace.locator("summary").click();
        await expect(trace).toContainText("BANK-4071");
        await capture(page, "returns-references");
        await trace.locator("summary").click();
        await capture(page, "returns-match");
        await button(page, "Thème sombre").click();
        await capture(page, "returns-dark");
        await button(page, "Thème clair").click();
        for (const width of [375, 320]) {
          await page.setViewportSize({ width, height: 920 });
          await capture(page, "returns-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 1100 });
        await button(page, "Voir le versement").click();
        await expect(page.locator(".bankMatch")).toContainText("BANK-4071");
        await expect(
          page.locator(".bankLine").filter({ hasText: "Remboursement" }),
        ).toContainText(refund);
        await capture(page, "returns-payout");
        await button(page, "Retour aux remboursements").click();
        await expect(trace).toContainText("Rapproché");
        await input(page, "reference").fill("inconnue-100");
        await input(page, "reference").press("Enter");
        await expect(
          page.getByText("Aucun résultat avec ces filtres."),
        ).toBeVisible();
        await expect(
          page.getByText(
            "Vérifiez la référence exacte et le prestataire sélectionné.",
          ),
        ).toBeVisible();
        await button(page, "Effacer la référence").click();
        await expect(page.locator(".bankTrace").first()).toBeVisible();
      }
      async function exerciseBilling(page, act, fiscal, settlement) {
        await tab(page, "Facturation").click();
        await button(page, "Profil de facturation").click();
        await page
          .getByRole("switch", { name: "Activer la facturation" })
          .click();
        const fill = async (fields) => {
          for (const [field, value] of Object.entries(fields))
            await input(page, field).fill(value);
        };
        await fill({
          company: "Atelier Horizon",
          address: "12 avenue des Arts, Abidjan",
          registration: "DEMO-2026",
        });
        await act();
        await button(page, "Nouveau produit").click();
        await fill({ name: "Studio Horizon", catalogCode: "studio" });
        await act();
        async function price(name, code, amount, trial) {
          await button(page, "Nouveau tarif").click();
          await fill({ name, catalogCode: code, amount, tax: "20" });
          if (trial) await input(page, "trialDays").fill(trial);
          else
            await page.locator('select[name="cadence"]').selectOption("once");
          await act();
          await expect(page.getByRole("dialog")).toHaveCount(0);
          await expect(page.locator(".billPrices")).toContainText(name);
        }
        if (settlement) {
          await price("Accompagnement", "studio-conseil", "8,40");
          const link = await enroll("Accompagnement", "Studio-Service");
          const customer = await page.context().newPage();
          const url =
            "http://127.0.0.1:" +
            Number(process.env.PAYRAKO_TEST_CHECKOUT_PORT || 4602);
          await customer.route("**/*", (route) =>
            new URL(route.request().url()).origin === url
              ? route.continue()
              : route.abort(),
          );
          await customer.goto(url + "/pay" + link);
          await input(customer, "consent").check();
          await customer
            .getByRole("button", { name: /Accepter et payer/ })
            .click();
          await confirmInvoicePayment(customer, settlement, 840);
          await expect(
            customer.getByRole("heading", { name: "Paiement confirmé" }),
          ).toBeVisible({ timeout: 25000 });
          await tab(page, "Factures").click();
          const detail = page.locator(".billDetails");
          await expect(detail).toContainText("Payée");
          await button(page, "Émettre un avoir").click();
          await fill({ credit1: "3,00", reason: "Réduction commerciale" });
          const toggle = page.getByRole("switch", {
            name: "Rembourser automatiquement",
          });
          await expect(toggle).not.toBeChecked();
          await input(page, "consent").check();
          await toggle.click();
          await expect(input(page, "consent")).not.toBeChecked();
          await input(page, "consent").check();
          await button(page, "Créditer la totalité").click();
          await expect(input(page, "consent")).not.toBeChecked();
          await input(page, "consent").check();
          await fill({ credit1: "3,00" });
          await expect(input(page, "consent")).not.toBeChecked();
          await expect(submit(page)).toHaveText("Émettre et rembourser");
          await capture(page, "credit-confirm");
          await page.setViewportSize({ width: 375, height: 920 });
          await capture(page, "credit-confirm-375");
          await page.setViewportSize({ width: 1440, height: 1120 });
          await act();
          await expect(detail).toContainText("Remboursé");
          await expect(detail).toContainText("5,40");
          await capture(page, "credit-result");
          await button(page, "Thème sombre").click();
          await capture(page, "credit-result-dark");
          await button(page, "Thème clair").click();
          await detail.locator(".billSettlement summary").click();
          await expect(detail.locator(".billSettlement")).toContainText("v2");
          for (const width of [375, 320]) {
            await page.setViewportSize({ width, height: 940 });
            await capture(page, "credit-result-" + width);
          }
          await page.setViewportSize({ width: 1440, height: 1100 });
          await button(page, "Émettre un avoir").click();
          await button(page, "Créditer la totalité").click();
          await input(page, "reason").fill("Fin de prestation");
          await act();
          await button(page, "Rembourser cet avoir").click();
          await expect(page.getByRole("dialog")).toContainText("5,40");
          await capture(page, "credit-later");
          await act();
          await expect(
            detail.getByText("Remboursé", { exact: true }),
          ).toHaveCount(2);
          await expect(button(page, "Rembourser cet avoir")).toHaveCount(0);
          await capture(page, "credit-full");
          await customer.reload();
          await expect(
            customer.getByText("Remboursé", { exact: true }),
          ).toHaveCount(2);
          await customer.setViewportSize({ width: 375, height: 920 });
          await capture(customer, "credit-customer-375");
          await customer.close();
          await tab(page, "Remboursements").click();
          await expect(page.locator(".rfEvent")).toHaveCount(2);
          await expect(page.locator(".rfEvent").first()).toContainText("Avoir");
          await capture(page, "credit-history");
          return exerciseReconciliation(page, act);
        }
        if (fiscal) {
          await price("Licence Studio", "studio-licence", "3,00");
          await tab(page, "Taxes").click();
          for (const [category, tax] of [
            ["standard", "20"],
            ["reduit", "5,50"],
          ]) {
            await button(page, "Ajouter une règle").click();
            await page.locator('select[name="country"]').selectOption("FR");
            await fill({ category, label: "TVA", tax });
            await act();
            await expect(button(page, "Modifier FR " + category)).toBeVisible();
          }
          await capture(page, "fiscal-taxes");
          await button(page, "Thème sombre").click();
          await capture(page, "fiscal-taxes-dark");
          await button(page, "Thème clair").click();
          for (const width of [320, 375, 768, 1024]) {
            await page.setViewportSize({ width, height: 960 });
            await capture(page, "fiscal-taxes-" + width);
          }
          await page.setViewportSize({ width: 1440, height: 1080 });
          const link = await enroll("Licence Studio", "Studio-2026");
          await tab(page, "Factures").click();
          const detail = page.locator(".billDetails");
          await expect(detail).toContainText("9,17");
          await capture(page, "fiscal-invoice");
          await button(page, "Émettre un avoir").click();
          await fill({ credit1: "3,00", reason: "Retrait d’une licence" });
          await expect(page.getByRole("dialog")).toContainText("6,17");
          await act();
          await expect(detail).toContainText("CN-");
          await capture(page, "fiscal-credit");
          const merchant = await pdf(
            page,
            page.getByRole("button", { name: /PDF CN/ }),
            true,
          );
          const bill = await pdf(page, button(page, "Télécharger le PDF"));
          for (const width of [375, 320]) {
            await page.setViewportSize({ width, height: 950 });
            await capture(page, "fiscal-credit-" + width);
          }
          const customer = await page.context().newPage();
          const url =
            "http://127.0.0.1:" +
            Number(process.env.PAYRAKO_TEST_CHECKOUT_PORT || 4602);
          await customer.route("**/*", (route) =>
            new URL(route.request().url()).origin === url
              ? route.continue()
              : route.abort(),
          );
          await customer.goto(url + "/pay" + link);
          await expect(customer.locator(".payerLines")).toContainText("6,17");
          expect(
            (
              await pdf(
                customer,
                customer.getByRole("button", { name: /PDF CN/ }),
                true,
              )
            ).equals(merchant),
          ).toBe(true);
          expect(
            (
              await pdf(
                customer,
                customer.getByRole("button", { name: /PDF INV/ }),
              )
            ).equals(bill),
          ).toBe(true);
          for (const width of [1440, 375, 320]) {
            await customer.setViewportSize({ width, height: 960 });
            await capture(customer, "fiscal-payer-" + width);
          }
          await customer.close();
          return;
        }
        await price("Équipe", "team-month", "2,55", "14");
        await price("Frais de mise en service", "setup", "3,60");
        await capture(page, "billing");
        await button(page, "Thème sombre").click();
        await capture(page, "billing-dark");
        await button(page, "Thème clair").click();
        for (const width of [320, 375, 768, 1024]) {
          await page.setViewportSize({ width, height: 930 });
          await capture(page, "billing-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        async function enroll(label, reference) {
          await tab(page, "Catalogue").click();
          await button(
            page.locator(".billPrice").filter({ hasText: label }),
            "Créer un contrat",
          ).click();
          if (fiscal) {
            await page
              .getByRole("switch", {
                name: "Plusieurs lignes et taxes par pays",
              })
              .click();
            await page.locator('select[name="country"]').selectOption("FR");
            await page
              .locator('select[name="category0"]')
              .selectOption("standard");
            await input(page, "quantity0").fill("2");
            await button(page, "Ajouter une ligne").click();
            await page
              .locator('select[name="pricing1"]')
              .selectOption("exclusive");
            await page
              .locator('select[name="category1"]')
              .selectOption("reduit");
            await expect(
              page.getByRole("dialog").locator(".billAmount"),
            ).toContainText("9,17");
            await page.setViewportSize({ width: 375, height: 930 });
            await capture(page, "fiscal-composer-375");
            await page.setViewportSize({ width: 1440, height: 1080 });
            await capture(page, "fiscal-composer");
          }
          await fill({
            reference,
            name: "Client Démo",
            address: "Cocody, Abidjan",
          });
          await act();
          const link = await page
            .locator("[role=dialog] input[readonly]")
            .inputValue();
          expect(link.startsWith("https://pay.example.org/pay#sub_live_")).toBe(
            true,
          );
          await button(page, "Terminé").click();
          await expect(page.locator(".billCenter")).toContainText(reference);
          return new URL(link).hash;
        }
        const trial = await enroll("Équipe", "Studio-Essai");
        const payer = await page.context().newPage();
        const origin =
          "http://127.0.0.1:" +
          Number(process.env.PAYRAKO_TEST_CHECKOUT_PORT || 4602);
        await payer.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        await payer.goto(origin + "/pay" + trial);
        await expect(button(payer, "Démarrer l’essai gratuit")).toBeVisible();
        await capture(payer, "billing-trial");
        await button(payer, "Démarrer l’essai gratuit").click();
        await expect(
          payer.getByRole("heading", { name: "Essai en cours" }),
        ).toBeVisible();
        const invoice = await enroll(
          "Frais de mise en service",
          "Studio-Installation",
        );
        await tab(page, "Factures").click();
        await expect(page.locator(".billDetails")).toContainText("3,60");
        await capture(page, "billing-invoices");
        async function pdf(target, control, credit = false) {
          const [download] = await Promise.all([
            target.waitForEvent("download", { timeout: 8500 }),
            control.click(),
          ]);
          expect(download.suggestedFilename()).toMatch(
            credit ? /^CN-[0-9-]+[.]pdf$/ : /^INV-[0-9-]+[.]pdf$/,
          );
          const chunks = [];
          for await (const chunk of await download.createReadStream())
            chunks.push(chunk);
          return Buffer.concat(chunks);
        }
        const first = await pdf(page, button(page, "Télécharger le PDF"));
        expect(first.subarray(0, 5).toString()).toBe("%PDF-");
        await page.setViewportSize({ width: 375, height: 900 });
        await capture(page, "billing-invoices-375");
        await payer.goto("about:blank");
        await payer.setViewportSize({ width: 375, height: 900 });
        await payer.goto(origin + "/pay" + invoice);
        const download = payer.getByRole("button", { name: /PDF INV/ });
        await expect(download).toBeVisible();
        await capture(payer, "billing-once");
        await button(payer, "Annuler la facture").click();
        await expect(
          payer.getByText(/Vous allez annuler cette facture/),
        ).toBeVisible();
        await button(payer, "English").click();
        await expect(
          payer.getByText(/You’re about to cancel this invoice/),
        ).toBeVisible();
        await button(payer, "Keep invoice").click();
        await button(payer, "Français").click();
        expect((await pdf(payer, download)).equals(first)).toBe(true);
        await payer.close();
      }
      async function exerciseSubscriptions(
        page,
        request,
        { path, secret, account, journey },
      ) {
        await button(page, "Développeurs").click();
        await tab(page, "Abonnements").click();
        const act = await enableFactor(page);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await page.goto(testBase + "/#developers?status=subscriptions");
        await expect(tab(page, "Abonnements")).toHaveAttribute(
          "aria-selected",
          "true",
        );
        const create = button(page, "Nouvel abonnement");
        await expect(create).toBeDisabled();
        await button(page, "Réglages").click();
        await page
          .getByRole("switch", { name: "Autoriser les abonnements réels" })
          .click();
        await act();
        if (journey === "credit") {
          await expect(create).toBeEnabled();
          await tab(page, "Remboursements").click();
          await button(page, "Réglages").click();
          await page
            .getByRole("switch", { name: "Autoriser les remboursements réels" })
            .click();
          await act();
          await expect(button(page, "Rembourser")).toBeEnabled();
          return exerciseBilling(page, act, false, {
            request,
            path,
            secret,
            account,
          });
        }
        if (journey === "billing" || journey === "fiscal") {
          await expect(create).toBeEnabled();
          return exerciseBilling(page, act, journey === "fiscal");
        }
        await create.click();
        await page
          .getByRole("textbox", { name: "Référence unique" })
          .fill("Atelier-Premium");
        await input(page, "amount").fill("2,55");
        await input(page, "cycles").fill("12");
        await submit(page).click();
        await expect(page.locator("[role=dialog]")).toContainText("2,55");
        await act();
        const link = await page
          .locator("[role=dialog] input[readonly]")
          .inputValue();
        expect(link.startsWith("https://pay.example.org/pay#sub_live_")).toBe(
          true,
        );
        await button(page, "Terminé").click();
        await expect(page.locator(".subDetail")).toContainText("À autoriser");
        const payer = await page.context().newPage();
        const origin =
          "http://127.0.0.1:" +
          Number(process.env.PAYRAKO_TEST_CHECKOUT_PORT || 4602);
        await payer.route("**/*", (route) =>
          new URL(route.request().url()).origin === origin
            ? route.continue()
            : route.abort(),
        );
        await payer.goto(origin + "/pay" + new URL(link).hash);
        await expect(
          payer.getByRole("heading", { name: "Votre abonnement" }),
        ).toBeVisible();
        await capture(payer, "subscription-checkout");
        await payer.setViewportSize({ width: 320, height: 880 });
        await capture(payer, "subscription-checkout-320");
        const pay = payer.getByRole("button", { name: /Accepter et payer/ });
        await pay.click();
        await expect(input(payer, "consent")).not.toBeChecked();
        await input(payer, "consent").check();
        await button(payer, "English").click();
        await expect(payer.locator("html")).toHaveAttribute("lang", "en");
        await expect(input(payer, "consent")).toBeChecked();
        await expect(
          payer.getByRole("button", { name: /Agree and pay/ }),
        ).toBeVisible();
        await capture(payer, "subscription-checkout-en-320");
        await button(payer, "Français").click();
        await expect(payer.locator("html")).toHaveAttribute("lang", "fr");
        await pay.click();
        await confirmInvoicePayment(
          payer,
          { request, path, secret, account },
          255,
        );
        await expect(
          payer.getByRole("heading", { name: "Abonnement actif" }),
        ).toBeVisible({ timeout: 20000 });
        const refresh = button(page, "Actualiser les abonnements");
        await refresh.click();
        await expect(page.locator(".subDetail")).toContainText("1 / 12");
        await button(page, "Lien privé").click();
        await act();
        expect(
          (await page.locator("[role=dialog] input[readonly]").inputValue()) ===
            link,
        ).toBe(true);
        await button(page, "Terminé").click();
        const search = page.getByRole("searchbox", {
          name: "Référence exacte",
        });
        await search.fill("absent");
        await search.press("Enter");
        await expect(page.locator(".subEmpty")).toContainText("Aucun résultat");
        await button(page, "Effacer").click();
        await expect(page.locator(".subDetail")).toContainText("1 / 12");
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await capture(page, "subscriptions");
        await button(page, "Thème sombre").click();
        await capture(page, "subscriptions-dark");
        await button(page, "Thème clair").click();
        for (const width of [320, 375, 768, 1024]) {
          await page.setViewportSize({ width, height: 930 });
          await capture(page, "subscriptions-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Mettre en pause").click();
        await act();
        await button(page, "Reprendre").click();
        await act();
        await expect(button(page, "Mettre en pause")).toBeVisible();
        await button(payer, "Actualiser le statut").click();
        await button(payer, "Résilier l’abonnement").click();
        await button(payer, "Confirmer la résiliation").click();
        await expect(
          payer.getByRole("heading", { name: "Abonnement résilié" }),
        ).toBeVisible();
        await payer.close();
        await refresh.click();
        await expect(page.locator(".subDetail")).toContainText(
          "Résilié par le payeur",
        );
        await expect(button(page, "Lien privé")).toHaveCount(0);
        await tab(page, "API réelle").click();
        await button(page, "Créer une clé réelle").click();
        await input(page, "name").fill("Serveur abonnements");
        await page.getByRole("switch", { name: "Abonnements" }).click();
        await act();
        await button(page, "J’ai sauvegardé ma clé").click();
        await expect(
          button(page, "Modifier Serveur abonnements"),
        ).toBeVisible();
      }
      async function exerciseDisputes(
        page,
        request,
        { path, secret, requestId },
      ) {
        const suffix = requestId.slice(8);
        const data = JSON.stringify({
          object: "event",
          id: "evt_" + randomUUID(),
          livemode: true,
          type: "charge.dispute.created",
          data: {
            object: {
              object: "dispute",
              id: "dp_" + suffix,
              charge: "ch_" + suffix,
              livemode: true,
              amount: 99,
              currency: "eur",
            },
          },
        });
        const now = Math.floor(Date.now() / 1000);
        const headers = {
          "Content-Type": "application/json",
          "Stripe-Signature":
            "t=" +
            now +
            ",v1=" +
            createHmac("sha256", secret)
              .update(now + "." + data)
              .digest("hex"),
        };
        for (let i = 0; i < 2; i++)
          expect(
            (await request.post(testBase + path, { headers, data })).status(),
          ).toBe(200);
        await button(page, "Développeurs").click();
        await tab(page, "Litiges").click();
        const act = await enableFactor(page);
        await button(page, "Développeurs").click();
        await tab(page, "Litiges").click();
        await expect(page.locator(".dpRows button")).toHaveCount(1);
        const respond = button(page, "Répondre au litige");
        await expect(respond).toBeDisabled();
        await button(page, "Réglages").click();
        await page
          .getByRole("switch", { name: "Autoriser les réponses réelles" })
          .click();
        await act();
        await expect(respond).toBeEnabled();
        await expect(page.locator(".dpCase")).toContainText("0,99");
        const find = page.getByRole("textbox", {
          name: "Rechercher un dossier",
        });
        await find.fill("unrelated");
        await find.press("Enter");
        await expect(
          page.getByText("Aucun résultat", { exact: true }),
        ).toBeVisible();
        await button(page, "Effacer les filtres").click();
        await expect(respond).toBeEnabled();
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await capture(page, "disputes");
        await button(page, "Thème sombre").click();
        await capture(page, "disputes-dark");
        await button(page, "Thème clair").click();
        for (const width of [320, 375, 768, 1024]) {
          await page.setViewportSize({ width, height: 930 });
          await capture(page, "disputes-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await respond.click();
        const file = page.locator("[role=dialog] input[type=file]");
        await file.setInputFiles({
          name: "bad.pdf",
          mimeType: "application/pdf",
          buffer: Buffer.from("wrong"),
        });
        await button(page, "Vérifier la réponse").click();
        await expect(page.getByText(/Vérifiez le texte/)).toBeVisible();
        await file.setInputFiles([]);
        const message =
          "Livraison confirmée le 4 décembre par le transporteur.";
        await page.locator("textarea[name=statement]").fill(message);
        await button(page, "Vérifier la réponse").click();
        await expect(page.locator(".dpReview")).toContainText(message);
        await capture(page, "disputes-review");
        await act();
        await expect(page.locator(".dpCase")).toContainText(
          "Réponse transmise",
        );
        await expect(respond).toHaveCount(0);
        await page.reload();
        await expect(page.locator(".dpTimeline li")).toHaveCount(3);
        await expect(page.locator(".dpCase")).toContainText("En examen");
        await expect(page.locator(".dpCase")).not.toContainText(message);
        expect(
          await page.evaluate(
            (m) =>
              [localStorage, sessionStorage].some((store) =>
                JSON.stringify(store).includes(m),
              ),
            message,
          ),
        ).toBe(false);
        await capture(page, "disputes-sent");
      }
      async function exerciseRefunds(page) {
        await button(page, "Remboursements").click();
        await expect(page.locator(".payments")).toBeVisible();
        await button(page, "Gérer les remboursements").click();
        await expect(button(page, "Réglages")).toBeDisabled();
        const act = await enableFactor(page);
        await button(page, "Développeurs").click();
        await tab(page, "Remboursements").click();
        await expect(button(page, "Rembourser")).toHaveCount(0);
        await button(page, "Réglages").click();
        await page
          .getByRole("switch", { name: "Autoriser les remboursements réels" })
          .click();
        await act();
        await expect(button(page, "Rembourser")).toBeEnabled();
        const balance = page.locator(".rfBreakdown meter");
        await expect(balance).toHaveAttribute("value", "255");
        await input(page, "find").fill("1048");
        await input(page, "find").press("Enter");
        await button(page, "Rembourser").click();
        await page.getByRole("radio", { name: "Partiel" }).check();
        await input(page, "refundReference").fill("RET-1048-A");
        await input(page, "refundAmount").fill("2,56");
        const review = button(page, "Vérifier le remboursement");
        await expect(review).toBeDisabled();
        await input(page, "refundAmount").fill("0,40");
        await review.press("Enter");
        await expect(page.locator(".rfReview")).toContainText("2,15");
        await button(page, "Retour").click();
        await expect(input(page, "refundReference")).toHaveValue("RET-1048-A");
        await review.click();
        await capture(page, "refunds-review");
        await act();
        await expect(balance).toHaveAttribute("value", "215");
        await expect(page.locator(".rfEvent")).toContainText("Remboursé");
        await page.evaluate(() =>
          window.scrollTo({ top: 0, behavior: "instant" }),
        );
        await capture(page, "refunds");
        await button(page, "Thème sombre").click();
        await capture(page, "refunds-dark");
        await button(page, "Thème clair").click();
        for (const width of [320, 375, 768, 1024]) {
          await page.setViewportSize({ width, height: 930 });
          await capture(page, "refunds-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Rembourser").click();
        await expect(
          page.getByRole("radio", { name: "Solde total" }),
        ).toBeChecked();
        await input(page, "refundReference").fill("RET-1048-B");
        await review.click();
        await expect(page.locator(".rfReview")).toContainText("0,00");
        await act();
        await expect(balance).toHaveAttribute("value", "0");
        await page.reload();
        await expect(page.locator(".rfEvent")).toHaveCount(2);
        await button(page, "Paiement sélectionné").click();
        await expect(page.locator(".rfEvent").first()).toContainText("2,15");
        await expect(button(page, "Rembourser")).toHaveCount(0);
        await capture(page, "refunds-complete");
        await button(page, "Remboursements").click();
        await expect(page.locator(".payments tbody tr")).toHaveCount(2);
        await page.locator(".identifier").first().click();
        await button(page, "Paiement d’origine").click();
        await expect(page.locator(".payments tbody tr")).toHaveCount(1);
        await expect(page.locator(".payments tbody")).toContainText("2,55");
      }
      async function addReceiver(page, path = "/webhooks/payrako") {
        await button(page, "Ajouter une destination").click();
        await input(page, "url").fill("https://shop.example" + path);
        await capture(page, "sync-configuration");
        const saved = page.waitForResponse(
          (r) =>
            r.url() === testBase + "/credentials/live" &&
            r.request().postDataJSON().command?.action === "destination",
        );
        await confirm(page);
        const response = await saved;
        expect(response.headers()["cache-control"]).toContain("no-store");
        const { secret } = await response.json();
        expect(!!secret).toBe(true);
        await expect(page.locator(".secretDisplay code")).toBeVisible();
        await button(page, "J’ai sauvegardé ma clé").click();
        await button(page, "Envoyer un test").click();
        expect(
          await page.evaluate(
            (value) =>
              [
                document.documentElement.innerHTML,
                JSON.stringify(localStorage),
                JSON.stringify(sessionStorage),
              ].every((s) => !s.includes(value)),
            secret,
          ),
        ).toBeTruthy();
      }
      test("live sync destination proof, failed delivery log and removal", async ({
        page,
      }) => {
        test.setTimeout(80000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        await button(page, "Rapprochement").click();
        await expect(
          page.getByText("Aucun résultat", { exact: true }),
        ).toBeVisible();
        await capture(page, "sync-empty");
        await addReceiver(page, "/wrong");
        await expect(page.getByText(/Échec du test/)).toBeVisible();
        await tab(page, "Envois").click();
        await expect(page.locator(".syncRow")).toContainText("HTTP 403");
        await expect(button(page, "Rejouer")).toHaveCount(0);
        await capture(page, "sync-failure");
        await button(page, "Retirer").click();
        await confirm(page);
        await expect(button(page, "Ajouter une destination")).toBeVisible();
        await switchMode(page, "sandbox");
        await expect(page.locator(".syncPanel")).toHaveCount(0);
      });

      test("statement sync enrolls, imports automatically, pauses, resumes and disconnects with history", async ({
        page,
      }) => {
        test.setTimeout(95000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        await button(page, "Rapprochement").click();
        await button(page, "Versements bancaires").click();
        await button(page, "Synchronisation").click();
        await expect(
          page.getByRole("heading", { name: "Synchronisation des relevés" }),
        ).toBeVisible();
        await capture(page, "sources-empty");
        await button(page, "Ajouter une source").click();
        await expect(input(page, "account")).toBeVisible();
        await page.locator("select[name=driver]").selectOption("bank_feed");
        await input(page, "label").fill("Compte principal");
        await input(page, "endpoint").fill(
          "https://reports.example.org/credits",
        );
        await capture(page, "sources-form");
        const key = randomUUID();
        await input(page, "secret").fill(key);
        await input(page, "consent").check();
        await confirm(page);
        const runs = page.locator(".sourceRun"),
          source = page.locator(".sourceRecord");
        await expect(runs.filter({ hasText: "Importé" })).toHaveCount(1, {
          timeout: 16000,
        });
        await expect(source).toContainText("Prochain fichier · 2");
        await button(page, "Suspendre").click();
        await confirm(page);
        await expect(source).toContainText("En pause");
        await expect(button(page, "Synchroniser")).toBeDisabled();
        const manage = button(page, "Gérer la source · Compte principal");
        await manage.click();
        await page.locator("select[name=minutes]").selectOption("360");
        await confirm(page);
        await expect(source).toContainText("Toutes les 6 h");
        await button(page, "Reprendre").click();
        await confirm(page);
        await expect(runs.first()).toContainText("En attente", {
          timeout: 16000,
        });
        await expect(runs.filter({ hasText: "Importé" })).toHaveCount(1);
        expect(
          await page.evaluate(
            (value) =>
              [
                document.documentElement.outerHTML,
                JSON.stringify(localStorage),
                JSON.stringify(sessionStorage),
              ].every((s) => !s.includes(value)),
            key,
          ),
        ).toBe(true);
        await capture(page, "sources-list");
        for (const width of [320, 390, 768, 1024]) {
          await page.setViewportSize({ width, height: 930 });
          await capture(page, "sources-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await manage.click();
        await page.locator("select[name=action]").selectOption("disconnect");
        await confirm(page);
        await expect(source).toHaveCount(0);
        await expect(runs.filter({ hasText: "Importé" })).toHaveCount(1);
        await button(page, "Versements bancaires").click();
        await tab(page, "Crédits").click();
        await expect(page.locator(".bankRow")).toHaveCount(1);
        await expect(page.locator(".bankRow")).toContainText("BANK-SYNC");
      });
      test("statement sync with Qonto recovers from revoked access and deduplicates the overlap", async ({
        page,
      }) => {
        test.setTimeout(85000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        await button(page, "Rapprochement").click();
        await button(page, "Versements bancaires").click();
        await button(page, "Synchronisation").click();
        await button(page, "Connecter une banque").click();
        await input(page, "label").fill("Qonto Europe");
        // Keep yesterday's fixture inside one seven-day window. A queued
        // catch-up page would race the manual resync under test.
        await input(page, "since").fill(
          new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
        );
        await input(page, "login").fill("fixture");
        await input(page, "account").fill(randomUUID());
        await input(page, "secret").fill(randomUUID());
        await input(page, "consent").check();
        await confirm(page);
        const source = page.locator(".sourceRecord");
        await expect(source).toContainText("À examiner", { timeout: 16000 });
        await capture(page, "sources-attention");
        await button(page, "Gérer la source · Qonto Europe").click();
        await page.locator("select[name=action]").selectOption("rotate");
        await input(page, "secret").fill("ready-" + randomUUID());
        await confirm(page);
        const run = page.locator(".sourceRun").first();
        await expect(run).toContainText("Importé", { timeout: 16000 });
        await button(page, "Synchroniser").click();
        await confirm(page);
        await expect(run).toContainText("Déjà connus · 1", { timeout: 16000 });
        await capture(page, "sources-qonto");
      });
      test("notification channels verify email and SMS recipients, deliver a case, surface failures and protect channel changes", async ({
        page,
      }) => {
        test.setTimeout(155000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        await button(page, "Rapprochement").click();
        await button(page, "Écarts et alertes").click();
        await button(page, "Règles et alertes").click();
        await input(page, "graceHours").fill("0");
        await input(page, "orphans").check();
        await confirm(page);
        await expect(page.locator(".casePolicy")).toContainText("0 h");
        await button(page, "E-mail et SMS").click();
        await expect(page.locator(".noticeColumn")).toHaveCount(2);
        await assertLocalLogo(page, ".noticeCatalog", "resend");
        await assertLocalLogo(page, ".noticeCatalog", "twilio");
        await assertLocalLogo(page, ".noticeCatalog", "djosend");
        await capture(page, "channels-empty");
        const routes = page.locator(".noticeRoute"),
          log = page.locator(".noticeEvent");
        async function add(email) {
          await button(
            page,
            email ? "Ajouter un e-mail" : "Ajouter un SMS",
          ).click();
          const initial = email ? "resend" : "twilio";
          await assertLocalLogo(page, ".noticeChoices", initial);
          await assertLocalLogo(page, ".noticeChoices", "brevo");
          await expect(
            page.locator("input[name=provider]:checked"),
          ).toHaveValue(initial);
          if (!email) {
            await expect(input(page, "account")).toBeVisible();
            await page.getByRole("radio", { name: "Brevo" }).check();
            await expect(input(page, "account")).toHaveCount(0);
            await assertLocalLogo(page, ".noticeChoices", "djosend");
            await page.getByRole("radio", { name: "Djosend" }).check();
            await expect(page.locator(".noticeForm")).toContainText(
              "messages:write",
            );
            await expect(input(page, "sender")).not.toHaveAttribute("required");
            await capture(page, "channels-sms");
            await page.setViewportSize({ width: 320, height: 940 });
            await capture(page, "channels-sms-320");
            await page.setViewportSize({ width: 1440, height: 960 });
          }
          if (email) await capture(page, "channels-provider");
          await input(page, "sender").fill(
            email ? "finance@example.org" : randomUUID(),
          );
          await input(page, "secret").fill(randomUUID());
          await input(page, "recipient").fill(
            email ? "operations@example.org" : "+12025550192",
          );
          await submit(page).click();
          await page.locator("select[name=priority]").selectOption("all");
          await input(page, "consent").check();
          if (email) await capture(page, "channels-rules");
          await confirm(page);
          await expect(page.locator(".noticeForm")).toHaveCount(0);
          const route = routes.filter({
            hasText: email ? "Resend" : "Djosend",
          });
          const brand = email ? "resend" : "djosend";
          await assertLocalLogo(page, ".noticeRoute", brand);
          await assertLocalLogo(page, ".noticeEvent", brand);
          await expect(route).toContainText("À vérifier");
          await expect(log.first()).toContainText("Accepté", {
            timeout: 15000,
          });
          await expect(page.locator(".noticePanel")).not.toContainText(
            "operations@example.org",
          );
          await expect(page.locator(".noticePanel")).not.toContainText(
            "+12025550192",
          );
          await button(page, "Activer le canal").click();
          await assertLocalLogo(page, ".noticeForm", brand);
          if (email) {
            await input(page, "verification").fill("000000");
            await confirm(page);
            await expect(page.locator(".noticeForm")).toContainText(
              "Code incorrect",
            );
          }
          await input(page, "verification").fill("482615");
          await confirm(page);
          await expect(route).toContainText("Actif");
        }
        await add(true);
        await add(false);
        const reportKeys = {
          resend: "whsec_" + Buffer.from(randomUUID()).toString("base64"),
          djosend: randomUUID(),
        };
        const paths = {};
        for (const name of ["Resend", "Djosend"]) {
          const route = routes.filter({ hasText: name });
          const id = name.toLowerCase();
          await route
            .getByRole("button", { name: "Configurer le suivi" })
            .click();
          const form = page.locator(".noticeForm");
          const url = new URL(await form.locator("code").innerText());
          expect(url.origin).toBe("https://alerts.example.org");
          expect(url.pathname).toMatch(
            new RegExp("^/hooks/alerts/" + id + "/[a-f0-9-]{36}$"),
          );
          paths[id] = url.pathname;
          if (name === "Resend") await capture(page, "tracking-setup");
          if (name === "Djosend") await capture(page, "tracking-djosend");
          await input(page, "hookSecret").fill(reportKeys[id]);
          await confirm(page);
          await expect(form).toHaveCount(0);
          await expect(route).toContainText("En attente du premier retour");
          await expect(page.locator(".noticePanel")).not.toContainText(
            reportKeys[id],
          );
        }
        await button(page, "Écarts et alertes").click();
        await button(page, "Rapprochement réel").click();
        await button(page, "Versements bancaires").click();
        await button(page, "Importer un relevé").click();
        await page.locator("select[name=source]").selectOption("bank");
        await page.locator(".bankForm input[type=file]").setInputFiles({
          name: "credit.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(
            "entry_id,booked_on,currency,amount,reference\nBANK-777,2025-11-19,XOF,43000,TR-077",
          ),
        });
        await button(page, "Vérifier le relevé").click();
        await confirm(page);
        await expect(page.locator(".bankForm")).toHaveCount(0);
        await button(page, "Écarts et alertes").click();
        await button(page, "Contrôler maintenant").click();
        await expect(page.locator(".caseRow")).toHaveCount(1);
        await button(page, "E-mail et SMS").click();
        await expect(
          log
            .filter({ hasText: "Écart détecté" })
            .filter({ hasText: "Accepté" }),
        ).toHaveCount(2, { timeout: 18000 });
        const updates = page.waitForResponse(
          (r) =>
            r.url().endsWith("/credentials/live") &&
            r.request().headers()["x-payrako-intent"] ===
              "live-notifications" &&
            r.request().postDataJSON().command.action === "history",
        );
        await button(page, "Actualiser les envois").click();
        const view = await (await updates).json();
        const timestamp = String(Math.floor(Date.now() / 1000));
        for (const job of view.jobs.filter((j) => j.purpose === "case")) {
          const { provider, id } = job;
          const path = paths[provider],
            email = provider === "resend",
            event = randomUUID();
          const data = email
            ? { type: "email.delivered", data: { email_id: id } }
            : {
                type: "message.delivery_report",
                id: event,
                data: { messageId: id, status: "failed", channel: "sms" },
              };
          const raw = JSON.stringify(data, null, 2);
          const headers = {
            "content-type": "application/json",
            ...(email
              ? {
                  "svix-id": event,
                  "svix-timestamp": timestamp,
                  "svix-signature":
                    "v1," +
                    createHmac(
                      "sha256",
                      Buffer.from(reportKeys.resend.slice(6), "base64"),
                    )
                      .update(event + "." + timestamp + "." + raw)
                      .digest("base64"),
                }
              : {
                  "x-djosend-event-id": event,
                  "x-djosend-event-type": data.type,
                  "x-djosend-timestamp": timestamp,
                  "x-djosend-signature":
                    "v1=" +
                    createHmac("sha256", reportKeys.djosend)
                      .update(timestamp + "." + raw)
                      .digest("hex"),
                }),
          };
          const send = async (payload) =>
            (
              await page.request.post(testBase + path, {
                data: payload,
                headers,
              })
            ).status();
          expect(await send(raw + " ")).toBe(401);
          expect(await send(raw)).toBe(200);
          expect(await send(raw)).toBe(200);
        }
        await button(page, "Actualiser les envois").click();
        const sms = log
          .filter({ hasText: "Djosend" })
          .filter({ hasText: "Écart détecté" });
        await expect(sms).toContainText("Non livré");
        await expect(
          sms.getByRole("button", { name: "Réessayer" }),
        ).toHaveCount(0);
        const delivered = log
          .filter({ hasText: "Resend" })
          .filter({ hasText: "Écart détecté" });
        await expect(delivered).toContainText("Livré");
        await delivered.locator("summary").click();
        await expect(delivered.locator(".noticeFacts li")).toHaveCount(2);
        await capture(page, "tracking");
        await page.setViewportSize({ width: 390, height: 900 });
        await capture(page, "tracking-mobile");
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.locator('[data-metric="delivered"]').click();
        await expect(log).toHaveCount(1);
        await expect(log.first()).toContainText("Resend");
        await page.locator('[data-metric="undelivered"]').click();
        await expect(log.first()).toContainText("Non livré");
        await button(page, "Marquer comme traité").click();
        await confirm(page);
        await expect(sms).toContainText("Traité");
        await expect(page.locator(".noticeForm")).toHaveCount(0);
        await capture(page, "channels");
        for (const width of [320, 390, 768, 1024]) {
          await page.setViewportSize({ width, height: 940 });
          await capture(page, "channels-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await log.first().getByRole("button", { name: "Dossier" }).click();
        await expect(page.locator(".caseLayout")).toContainText("BANK-777");
        await button(page, "E-mail et SMS").click();
        const email = routes.filter({ hasText: "Resend" });
        await email.getByRole("button", { name: "Envoyer un test" }).click();
        await confirm(page);
        await expect(log.first()).toContainText("Échec", { timeout: 16000 });
        await button(page, "Envois à examiner · 1").click();
        await expect(log).toHaveCount(1);
        await capture(page, "channels-failure");
        await button(page, "Marquer comme traité").click();
        await confirm(page);
        await expect(log.first()).toContainText("Traité");
        const manage = async (name) => {
          await email.getByRole("button", { name: /Gérer le canal/ }).click();
          await page.getByRole("menuitem", { name, exact: true }).click();
        };
        await manage("Désactiver le suivi");
        await confirm(page);
        await expect(email).toContainText("Désactivé");
        await manage("Modifier les règles");
        await page.locator("select[name=priority]").selectOption("critical");
        await input(page, "dailyLimit").fill("55");
        await confirm(page);
        await expect(email).toContainText("Critiques uniquement");
        await manage("Mettre en pause");
        await confirm(page);
        await expect(email).toContainText("En pause");
        await button(page, "Réactiver").click();
        await confirm(page);
        await expect(email).toContainText("Actif");
        await manage("Supprimer le canal");
        await confirm(page);
        await expect(routes).toHaveCount(1);
      });
      test("notification channels authenticate Twilio form posts and Brevo SMS bearer through the public receiver", async ({
        page,
      }) => {
        test.setTimeout(105000);
        await page.setViewportSize({ width: 1360, height: 900 });
        await setup(page);
        await switchMode(page, "production");
        await button(page, "Rapprochement").click();
        await button(page, "Écarts et alertes").click();
        await button(page, "E-mail et SMS").click();
        for (const provider of ["Twilio", "Brevo"]) {
          const twilio = provider === "Twilio";
          const account = "AC" + randomUUID().replaceAll("-", "");
          await button(page, "Ajouter un SMS").click();
          await page.getByRole("radio", { name: provider }).check();
          if (twilio) {
            await input(page, "account").fill(account);
            await input(page, "keyId").fill(
              "SK" + randomUUID().replaceAll("-", ""),
            );
          }
          await input(page, "sender").fill(twilio ? "+12025550101" : "Payrako");
          await input(page, "recipient").fill(
            twilio ? "+12025550114" : "+12025550115",
          );
          await input(page, "secret").fill(randomUUID());
          await submit(page).click();
          await input(page, "consent").check();
          await confirm(page);
          const route = page
            .locator(".noticeRoute")
            .filter({ hasText: provider });
          const latest = page
            .locator(".noticeEvent")
            .filter({ hasText: provider })
            .first();
          await expect(latest).toContainText("Accepté", { timeout: 14000 });
          await route.getByRole("button", { name: "Activer le canal" }).click();
          await input(page, "verification").fill("482615");
          await confirm(page);
          await route
            .getByRole("button", { name: "Configurer le suivi" })
            .click();
          const url = new URL(
            await page.locator(".noticeForm code").innerText(),
          );
          const secret = randomUUID().replaceAll("-", "");
          if (twilio) await input(page, "hookSecret").fill(secret);
          else await button(page, "Générer un jeton").click();
          const key = await input(page, "hookSecret").inputValue();
          expect(key.length).toBeGreaterThanOrEqual(32);
          await confirm(page);
          await expect(route).toContainText("En attente du premier retour");
          await route.getByRole("button", { name: "Envoyer un test" }).click();
          await confirm(page);
          await expect(latest).toContainText("En attente", { timeout: 16000 });
          const send = (headers, data) =>
            page.request.post(testBase + url.pathname, { headers, data });
          expect((await send({}, {})).status()).toBe(401);
          if (twilio) {
            const sid =
              "SM" + url.pathname.split("/").at(-1).replaceAll("-", "");
            const params = {
              MessageStatus: "delivered",
              MessageSid: sid,
              AccountSid: account,
              To: "+12025550114",
            };
            const signed =
              url.href +
              Object.keys(params)
                .sort()
                .map((k) => k + params[k])
                .join("");
            const signature = createHmac("sha1", key)
              .update(signed)
              .digest("base64");
            expect(
              (
                await send(
                  {
                    "Content-Type": "application/x-www-form-urlencoded",
                    "X-Twilio-Signature": signature,
                  },
                  new URLSearchParams(params).toString(),
                )
              ).status(),
            ).toBe(200);
          } else {
            const headers = { Authorization: "Bearer " + key };
            expect(
              (
                await send(headers, { msg_status: "delivered", messageId: 814 })
              ).status(),
            ).toBe(200);
          }
          await button(page, "Actualiser les envois").click();
          await expect(latest).toContainText("Livré");
          await expect(route).toContainText("Dernier retour");
        }
      });
      test("discrepancy rules, alerts, decisions, reminder and automatic resolution from source recovery", async ({
        page,
      }) => {
        test.setTimeout(140000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        await button(page, "Rapprochement").click();
        await addReceiver(page);
        await expect(
          page.getByText(/Test vérifié. Les envois sont activés/),
        ).toBeVisible();
        await button(page, "Écarts et alertes").click();
        await expect(page.locator(".caseEmpty")).toBeVisible();
        await capture(page, "cases-empty");
        await button(page, "Règles et alertes").click();
        await input(page, "graceHours").fill("0");
        await input(page, "escalationHours").fill("12");
        await input(page, "orphans").check();
        await page.locator("select[name=alerts]").selectOption("all");
        await input(page, "consent").check();
        await capture(page, "cases-settings");
        await confirm(page);
        await expect(page.locator(".casePolicy")).toContainText("12 h");
        await button(page, "Rapprochement réel").click();
        await button(page, "Versements bancaires").click();
        await button(page, "Importer un relevé").click();
        await page.locator("select[name=source]").selectOption("bank");
        await page.locator(".bankForm input[type=file]").setInputFiles({
          name: "credits.csv",
          mimeType: "text/csv",
          buffer: Buffer.from(
            "entry_id,booked_on,currency,amount,reference\nBANK-4071,2026-01-12,XOF,134200,TR-104\nBANK-4105,2026-01-12,EUR,907.15,TR-107\nBANK-4109,2026-01-12,XOF,45200,TR-108",
          ),
        });
        await button(page, "Vérifier le relevé").click();
        await confirm(page);
        await expect(page.locator(".bankForm")).toHaveCount(0);
        await button(page, "Synchronisation").click();
        await button(page, "Connecter une banque").click();
        await input(page, "label").fill("Qonto Europe");
        // Keep yesterday's fixture inside one seven-day window. A queued
        // catch-up page would race the manual resync under test.
        await input(page, "since").fill(
          new Date(Date.now() - 2 * 86400000).toISOString().slice(0, 10),
        );
        await input(page, "login").fill("fixture");
        await input(page, "account").fill(randomUUID());
        await input(page, "secret").fill(randomUUID());
        await input(page, "consent").check();
        await confirm(page);
        await expect(page.locator(".sourceRecord")).toContainText(
          "À examiner",
          { timeout: 16000 },
        );
        await button(page, "Versements bancaires").click();
        await button(page, "Écarts et alertes").click();
        await button(page, "Contrôler maintenant").click();
        const list = page.locator(".caseRow");
        await expect(list).toHaveCount(4);
        await expect(list.first()).toContainText("Qonto Europe");
        await capture(page, "cases-list");
        for (const width of [320, 390, 768, 1024]) {
          await page.setViewportSize({ width, height: 940 });
          await capture(page, "cases-" + width);
        }
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Notifications").click();
        await page
          .getByRole("menuitem", { name: /Écarts réels non lus.*4/ })
          .click();
        await expect(page.locator("select[name=caseFilter]")).toHaveValue(
          "unread",
        );
        await page.locator("select[name=caseType]").selectOption("source");
        await expect(list).toHaveCount(1);
        await list.first().click();
        await button(page, "Marquer comme lu").click();
        await expect(button(page, "Marquer comme lu")).toHaveCount(0);
        const act = async (name, note) => {
          await button(page, name).click();
          await page.locator("textarea[name=note]").fill(note);
          await confirm(page);
          await expect(page.locator(".caseEvent").first()).toContainText(note);
        };
        await act("Prendre en charge", "Vérification des accès de lecture");
        await act("Ajouter une note", "Clé de lecture à renouveler");
        await expect(page.locator(".caseHistory")).toContainText("Livrée", {
          timeout: 15000,
        });
        await capture(page, "cases-detail");
        await page.setViewportSize({ width: 375, height: 950 });
        await capture(page, "cases-detail-mobile");
        await page.setViewportSize({ width: 1440, height: 960 });
        await act("Reporter", "Reprise après mise à jour");
        await act("Rouvrir", "Clé de remplacement disponible");
        await act("Accepter l’écart", "Maintenance autorisée par le marchand");
        await expect(page.locator(".caseLayout")).toContainText("Accepté");
        await button(page, "Voir les sources").click();
        await button(page, "Gérer la source · Qonto Europe").click();
        await page.locator("select[name=action]").selectOption("rotate");
        await input(page, "secret").fill("ready-" + randomUUID());
        await confirm(page);
        await expect(page.locator(".sourceRun").first()).toContainText(
          "Importé",
          { timeout: 16000 },
        );
        await button(page, "Versements bancaires").click();
        await button(page, "Écarts et alertes").click();
        await button(page, "Contrôler maintenant").click();
        await expect(page.getByText(/Contrôle terminé/)).toBeVisible();
        await page.locator("select[name=caseFilter]").selectOption("resolved");
        await list.filter({ hasText: "Qonto Europe" }).click();
        await expect(page.locator(".caseEvent").first()).toContainText(
          "Résolution automatique",
        );
      });
      async function verifyBankSettlement(page) {
        await button(page, "Versements bancaires").click();
        const importFile = async (source, csv) => {
          await button(page, "Importer un relevé").click();
          await page.locator('select[name="source"]').selectOption(source);
          if (source === "standard")
            await page.locator("textarea[name=csv]").fill(csv);
          else
            await page.locator(".bankForm input[type=file]").setInputFiles({
              name: "statement.csv",
              mimeType: "text/csv",
              buffer: Buffer.from(csv),
            });
          await button(page, "Vérifier le relevé").click();
          await expect(page.locator(".bankPreview")).toContainText(/98\sXOF/);
          if (source === "standard") await capture(page, "settlements-preview");
          await confirm(page);
          await expect(page.locator(".bankForm")).toHaveCount(0);
        };
        await importFile(
          "standard",
          "payout_id,paid_on,currency,transfer_reference,paid_amount,line_id,kind,payment_reference,gross,fee,net\nP-12,2026-12-28,XOF,TR-12,98,L-1,payment,order:CMD-1042,100,2,98",
        );
        await expect(page.locator(".bankPayout")).toContainText(
          "Tarif manquant",
        );
        await tab(page, "Tarifs").click();
        await button(page, "Ajouter un tarif").click();
        await input(page, "effective").fill("2026-12-01");
        await input(page, "percent").fill("1,50");
        await confirm(page);
        await expect(page.locator(".bankRow")).toContainText("1,5 %");
        await tab(page, "Versements").click();
        await expect(page.locator(".bankPayout")).toContainText("En attente");
        await importFile(
          "bank",
          "entry_id,booked_on,currency,amount,reference\nBANK-29,2026-12-29,XOF,98,TR-12",
        );
        await expect(page.locator(".bankRow")).toContainText("BANK-29");
        await tab(page, "Versements").click();
        await expect(page.locator(".bankPayout")).toContainText("Rapproché");
        await expect(page.locator(".bankTotal")).toContainText(/98\sXOF/);
        await capture(page, "settlements-list");
        for (const width of [320, 390, 768, 1024]) {
          await page.setViewportSize({ width, height: 920 });
          await capture(page, "settlements-" + width);
        }
        await page.locator(".bankPayout").click();
        await expect(page.locator(".bankMatch")).toContainText("BANK-29");
        await expect(page.locator(".bankLine")).toContainText("CMD-1042");
        await page.setViewportSize({ width: 320, height: 900 });
        await capture(page, "settlements-mobile");
        await page.setViewportSize({ width: 1440, height: 960 });
        await capture(page, "settlements-detail");
        const downloading = page.waitForEvent("download");
        await button(page, "Exporter le détail").click();
        const download = await downloading;
        const { readFile } = await import("node:fs/promises");
        expect(await readFile(await download.path(), "utf8")).toContain(
          '"CMD-1042",100,2,2,98',
        );
        await button(page, "Tous les versements").click();
        await tab(page, "Journal").click();
        await expect(page.locator(".bankRow")).toHaveCount(3);
        // A second credit repeating the bank reference must remove the implicit pair.
        await importFile(
          "bank",
          "entry_id,booked_on,currency,amount,reference\nBANK-30,2026-12-30,XOF,98,TR-12",
        );
        await tab(page, "Versements").click();
        await expect(page.locator(".bankPayout")).toContainText(
          "Référence ambiguë",
        );
        await page.locator(".bankPayout").click();
        await expect(page.locator(".bankCandidate")).toHaveCount(2);
        await capture(page, "settlements-review");
        await page
          .locator(".bankCandidate")
          .filter({ hasText: "BANK-29" })
          .getByRole("button")
          .click();
        await input(page, "reason").fill("Référence vérifiée sur avis");
        await confirm(page);
        await expect(page.locator(".bankMatch")).toContainText("Manuel");
        await button(page, "Dissocier le crédit").click();
        await input(page, "reason").fill("Correction de relevé");
        await confirm(page);
        await expect(page.locator(".bankCandidate")).toHaveCount(2);
        await button(page, "Tous les versements").click();
        await tab(page, "Imports").click();
        await button(page, "Retirer").first().click();
        await expect(button(page, "Conserver le relevé")).toBeVisible();
        await expect(page.getByRole("dialog")).toContainText(
          "Les remboursements resteront inchangés",
        );
        await input(page, "reason").fill("Retrait du deuxième crédit");
        await confirm(page);
        await expect(page.locator(".bankRow").first()).toContainText("Retiré");
        await tab(page, "Versements").click();
        await expect(page.locator(".bankPayout")).toContainText("Rapproché");
        await button(page, "Rapprochement réel").click();
      }
      test("live vault, signed Jèko receipt and merchant console with offline transport", async ({
        page,
        request,
      }) => {
        test.setTimeout(145000);
        const name = execFileSync(
          "docker",
          [
            "compose",
            "exec",
            "-T",
            "live",
            "node",
            "-p",
            "process.env.PAYRAKO_ENV",
          ],
          { encoding: "utf8" },
        ).trim();
        expect(name).toBe("live-fixture");
        const endpoint = testBase + "/credentials/live";
        const headers = { Origin: testBase, "X-Payrako-Intent": "live-jeko" };
        expect(
          (await request.post(endpoint, { headers, data: {} })).status(),
        ).toBe(401);
        page.setDefaultTimeout(9000);
        await page.setViewportSize({ width: 1440, height: 960 });
        await setup(page);
        await switchMode(page, "production");
        const external = [];
        await page.route("**/*", (route) => {
          if (new URL(route.request().url()).origin === testBase)
            return route.continue();
          external.push(new URL(route.request().url()).origin);
          return route.abort();
        });
        await tab(page, "Coffre PSP").click();
        await button(page, "Rapprochement réel").click();
        await addReceiver(page);
        await expect(
          page.getByText(/Test vérifié. Les envois sont activés/),
        ).toBeVisible();
        await button(page, "Coffre PSP").click();
        await page.getByRole("button", { name: /Jèko · Argent réel/ }).click();
        await expect(button(page, "Connecter Jèko")).toBeVisible();
        expect(
          (
            await page.request.post(endpoint, {
              headers: { ...headers, Origin: "https://cross.example" },
              data: {},
            })
          ).status(),
        ).toBe(403);
        for (const brand of ["orange", "wave", "djamo", "mtn", "moov"])
          await assertLocalLogo(page, ".livePanel", brand);
        await capture(page, "jeko-live-empty");
        const secret = randomUUID();
        async function setupJeko(replace = false) {
          await button(
            page,
            replace ? "Remplacer les clés" : "Connecter Jèko",
          ).click();
          if (!replace) await capture(page, "jeko-live-connect");
          await input(page, "apiKeyId").fill("fixture-id");
          await input(page, "apiKey").fill("fixture-only");
          await submit(page).click();
          await input(page, "successUrl").fill("https://shop.example/merci");
          await input(page, "errorUrl").fill("https://shop.example/erreur");
          if (!replace) await capture(page, "jeko-live-store");
          await input(page, "webhookSecret").fill(secret);
          await confirm(page);
          await expect(page.getByRole("dialog")).toHaveCount(0);
          await expect(page.locator(".liveStore")).toContainText(
            "Atelier Plateau",
          );
        }
        await setupJeko();
        await button(page, "Vérifier l’accès").click();
        await confirm(page);
        await expect(
          page.getByText(/Accès au magasin vérifié auprès de/),
        ).toBeVisible();
        await setupJeko(true);
        await expect(
          page.getByText("Version 2", { exact: true }),
        ).toBeVisible();
        await page.reload();
        await expect(button(page, "Nouvel encaissement")).toBeVisible();
        expect(
          await page.evaluate(
            (secret) =>
              ![
                document.documentElement.innerHTML,
                JSON.stringify(localStorage),
                JSON.stringify(sessionStorage),
              ].some((s) => s.includes(secret) || s.includes("fixture-only")),
            secret,
          ),
        ).toBeTruthy();
        await button(page, "Nouvel encaissement").click();
        await input(page, "orderId").fill("CMD-1042");
        await input(page, "amount").fill("100");
        await page.locator("select[name=method]").selectOption("mtn");
        await assertLocalLogo(page, ".p-network-select", "mtn");
        await capture(page, "jeko-live-operator");
        await input(page, "phone").fill("+225 07 00 00 00 00");
        await submit(page).click();
        await expect(input(page, "consent")).toBeVisible();
        await capture(page, "jeko-live-review");
        await input(page, "consent").check();
        const reply = page.waitForResponse(
          (r) =>
            r.url() === endpoint &&
            r.request().postDataJSON().command?.action === "confirm",
        );
        await confirm(page);
        expect((await reply).headers()["cache-control"]).toContain("no-store");
        await expect(page.getByText(/valider la demande USSD/)).toBeVisible();
        await expect(page.locator('a[href*="pay.jeko.africa"]')).toHaveCount(0);
        await capture(page, "jeko-live-pending");
        for (const width of [320, 375, 768, 1024]) {
          await page.setViewportSize({ width, height: 910 });
          await capture(page, "jeko-live-" + width);
        }
        const path = await page
          .locator(".liveReference code")
          .filter({ hasText: "/hooks/live/" })
          .textContent();
        const storeId = await page.locator(".liveStore code").textContent();
        const refs = await page
          .locator(".liveReceipt .liveReference code")
          .allTextContents();
        const body = JSON.stringify(
          {
            id: randomUUID(),
            status: "success",
            amount: { amount: 10000, currency: "XOF" },
            transactionType: "payment",
            paymentMethod: "mtn",
            storeId,
            transactionDetails: { id: refs[1], reference: refs[0] },
          },
          null,
          2,
        );
        const receipt = async (secret, payload = body) =>
          request.post(testBase + path, {
            headers: {
              "Content-Type": "application/json",
              "Jeko-Event": "TRANSACTION_COMPLETED",
              "Jeko-Signature": createHmac("sha256", secret)
                .update(payload)
                .digest("hex"),
            },
            data: payload,
          });
        expect((await receipt(randomUUID())).status()).toBe(401);
        expect(
          (await receipt(secret, body.replace("10000", "20000"))).status(),
        ).toBe(409);
        expect((await receipt(secret)).status()).toBe(200);
        expect((await receipt(secret)).status()).toBe(200);
        await page.setViewportSize({ width: 1440, height: 960 });
        await page.reload();
        await expect(page.locator(".liveReceipt")).toContainText("Confirmé");
        await capture(page, "jeko-live-success");
        await button(page, "Rapprochement réel").click();
        await expect(page.locator(".syncRow")).toContainText("CMD-1042");
        await capture(page, "sync-overview");
        await verifyBankSettlement(page);
        await tab(page, "Réceptions").click();
        await expect(page.getByText(/Doublons · 1/)).toBeVisible();
        await expect(button(page, "Marquer comme examiné")).toBeVisible();
        await expect(
          page.getByText(/Attendu · 100\sXOF · Reçu · 200\sXOF/),
        ).toBeVisible();
        await capture(page, "sync-receipts");
        for (const width of [320, 390, 768, 1024]) {
          await page.setViewportSize({ width, height: 920 });
          await capture(page, "sync-" + width);
        }
        await button(page, "Marquer comme examiné").click();
        await expect(
          page.getByText(/Écart marqué comme examiné/),
        ).toBeVisible();
        await page.setViewportSize({ width: 1440, height: 960 });
        await tab(page, "Envois").click();
        await expect(
          page.locator(".syncRow").filter({ hasText: "payment.confirmed" }),
        ).toContainText("Livré");
        await expect(page.locator(".syncRow")).toHaveCount(3);
        await button(page, "Rejouer").click();
        await capture(page, "sync-replay");
        await confirm(page);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        await expect(async () => {
          await button(page, "Actualiser le suivi").click();
          await expect(
            page.locator(".syncRow").filter({ hasText: "payment.pending" }),
          ).toContainText("Livré", { timeout: 1000 });
        }).toPass({ timeout: 9000 });
        await capture(page, "sync-deliveries");
        await input(page, "orderId").fill("CMD-1042");
        await input(page, "orderId").press("Enter");
        await expect(page.locator(".syncRow")).toHaveCount(2);
        await tab(page, "Contrôles").click();
        await expect(page.getByText("Aucun résultat")).toBeVisible();
        await page
          .locator(".syncEndpoint")
          .filter({ hasText: "Jèko" })
          .locator("summary")
          .click();
        await button(page, "Configurer Jèko").click();
        await expect(page.locator(".liveReceipt")).toContainText("Confirmé");
        await button(page, "Vue d’ensemble").click();
        await expect(page.locator(".activeAccounts strong")).toHaveText("1");
        await expect(page.locator(".historyCard tbody tr")).toHaveCount(1);
        await expect(page.locator(".watch")).toBeVisible();
        await capture(page, "production-connected");
        await page.locator(".addPayment").click();
        await page.getByRole("button", { name: /Jèko · Argent réel/ }).click();
        await expect(input(page, "orderId")).toBeVisible();
        await page.keyboard.press("Escape");
        await button(page, "Connecteurs").click();
        await expect(button(page, "Gérer le compte")).toBeVisible();
        await capture(page, "production-connectors");
        await button(page, "Gérer le compte").click();
        await button(page, "Déconnecter").click();
        await confirm(page);
        await expect(button(page, "Connecter Jèko")).toBeVisible();
        await button(page, "Coffre PSP").click();
        await tab(page, "Journal").click();
        await expect(
          page.getByText("Encaissement confirmé", { exact: true }),
        ).toHaveCount(1);
        await button(page, "Vue d’ensemble").click();
        const currency = page.getByRole("combobox", {
          name: "Devise des indicateurs",
        });
        await currency.selectOption("XOF");
        await expect(page.locator(".displayAmount strong")).toHaveText(
          new Intl.NumberFormat("fr-FR", {
            style: "currency",
            currency: "XOF",
          }).format(100),
        );
        await expect(page.locator(".historyCard tbody tr")).toHaveCount(1);
        await capture(page, "environment-collected");
        await button(page, "Paiements").click();
        await expect(page.locator(".payments tbody tr")).toHaveCount(1);
        await page
          .getByRole("searchbox", { name: "Rechercher par ID" })
          .fill("CMD-1042");
        await expect(page.locator(".identifier")).toHaveCount(1);
        await tab(page, "Réussies").click();
        await expect(page.locator(".identifier")).toHaveCount(1);
        await tab(page, "Remboursements").click();
        await expect(page.getByText("Aucun résultat")).toBeVisible();
        await tab(page, "Toutes").click();
        await expect(page.locator(".identifier")).toHaveCount(1);
        await capture(page, "production-payments");
        await page.locator(".identifier").click();
        await expect(page.getByRole("dialog")).toContainText("CMD-1042");
        await capture(page, "production-detail");
        await button(page.getByRole("dialog"), "Rapprochement").click();
        await expect(input(page, "orderId")).toHaveValue("CMD-1042");
        await expect(page.locator(".syncRow")).toContainText("CMD-1042");
        await button(page, "Paiements").click();
        await expect(page.locator(".payments tbody tr")).toHaveCount(1);
        await page.setViewportSize({ width: 375, height: 920 });
        await capture(page, "production-payments-mobile");
        await page.setViewportSize({ width: 1440, height: 960 });
        await button(page, "Analyses").click();
        await expect(page.locator(".daily")).toBeVisible();
        await capture(page, "production-analytics");
        await button(page, "Récurrences").click();
        await expect(button(page, "Gérer les abonnements")).toBeVisible();
        await button(page, "Transferts").click();
        await expect(button(page, "Nouvelle opération")).toBeDisabled();
        await expect(
          page.getByText("Transferts indisponibles en production"),
        ).toBeVisible();
        await button(page, "Activité").click();
        await expect(tab(page, "Webhooks")).toHaveAttribute(
          "aria-selected",
          "true",
        );
        await tab(page, "Rapprochement").click();
        await expect(page.locator(".syncRow").first()).toBeVisible();
        await button(page, "Vue d’ensemble").click();
        await page.setViewportSize({ width: 375, height: 920 });
        await capture(page, "environment-collected-mobile");
        await currency.selectOption("EUR");
        await expect(page.locator(".displayAmount strong")).toContainText(
          "0,00",
        );
        expect(external).toEqual([]);
      });
    }
    test("an integration key is shown once, acts within its grant, rotates and revokes", async ({
      page,
      request,
    }) => {
      test.setTimeout(90000);
      await page.setViewportSize({ width: 1440, height: 960 });
      await setup(page);
      await capture(page, "credentials-empty");
      await button(page, "Créer une clé").click();
      await input(page, "name").fill("Serveur boutique");
      await page.getByRole("switch", { name: "Encaissements" }).click();
      await capture(page, "credentials-form");
      const issue = async () => {
        const result = page.waitForResponse(
          (resp) =>
            resp.url() === testBase + "/credentials/access" &&
            resp.request().postDataJSON().command,
        );
        await confirm(page);
        const response = await result;
        expect(response.headers()["cache-control"]).toContain("no-store");
        const { secret } = await response.json();
        expect(!!secret).toBe(true);
        const shown = page.locator(".secretDisplay code");
        await expect(shown).toBeVisible();
        expect((await shown.textContent()).includes(secret)).toBe(false);
        await button(page, "Afficher la clé").click();
        expect((await shown.textContent()) === secret).toBe(true);
        await button(page, "J’ai sauvegardé ma clé").click();
        await expect(shown).toHaveCount(0);
        return secret;
      };
      const key = await issue();
      const api =
        "http://127.0.0.1:" +
        Number(process.env.PAYRAKO_TEST_API_PORT || 4600) +
        "/v1/operations";
      const status = async (value, write = false) => {
        const result = await request.fetch(api, {
          method: write ? "POST" : "GET",
          headers: {
            Authorization: "Bearer " + value,
            "Idempotency-Key": randomUUID(),
          },
          ...(write
            ? { data: { kind: "payment", currency: "XOF", amount: 500 } }
            : {}),
        });
        return result.status();
      };
      expect(await status(key, true)).toBe(201);
      expect(await status(key)).toBe(200);
      await page.reload();
      await expect(button(page, "Modifier Serveur boutique")).toBeVisible();
      expect(
        await page.evaluate(
          (value) =>
            ![
              document.body.innerText,
              JSON.stringify(localStorage),
              JSON.stringify(sessionStorage),
            ].some((text) => text.includes(value)),
          key,
        ),
      ).toBe(true);
      await capture(page, "credentials-keys");
      await button(page, "Modifier Serveur boutique").click();
      await page.getByRole("switch", { name: "Encaissements" }).click();
      await confirm(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(await status(key, true)).toBe(403);
      await button(page, "Renouveler Serveur boutique").click();
      const replacement = await issue();
      expect(await status(key)).toBe(401);
      expect(await status(replacement)).toBe(200);
      for (const width of [320, 375, 768, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        await capture(page, "credentials-keys-" + width);
      }
      await button(page, "Révoquer Serveur boutique").click();
      await confirm(page);
      await expect(page.getByRole("dialog")).toHaveCount(0);
      expect(await status(replacement)).toBe(401);
      await tab(page, "Journal").click();
      await expect(
        page.getByText("Clé API révoquée", { exact: true }),
      ).toBeVisible();
      await capture(page, "credentials-journal");
    });
    test("encrypted provider profiles can be checked, replaced and removed from the dashboard", async ({
      page,
    }) => {
      test.setTimeout(65000);
      await page.setViewportSize({ width: 1440, height: 960 });
      await setup(page);
      await tab(page, "Coffre PSP").click();
      const store = async (label) => {
        await button(page, label).click();
        const secret = "sk_test_" + randomUUID().replaceAll("-", "");
        await input(page, "psp_apiKey").fill(secret);
        await confirm(page);
        await expect(page.getByRole("dialog")).toHaveCount(0);
        expect(
          (await page.locator("body").textContent()).includes(secret),
        ).toBe(false);
      };
      await store("Configurer Stripe");
      await button(page, "Vérifier Stripe").click();
      await confirm(page);
      await expect(page.getByText(/Vérifié le/)).toBeVisible();
      await capture(page, "credentials-vault");
      await store("Remplacer Stripe");
      await expect(page.getByText(/v2 ·/)).toBeVisible();
      await page.setViewportSize({ width: 320, height: 820 });
      await capture(page, "credentials-vault-320");
      await button(page, "Supprimer Stripe").click();
      await confirm(page);
      await expect(button(page, "Configurer Stripe")).toBeVisible();
      await tab(page, "Journal").click();
      await expect(
        page.getByText("Identifiants supprimés", { exact: true }),
      ).toBeVisible();
    });
  }
  if (process.env.PAYRAKO_E2E_ACCESS_JEKO === "1") {
    test("a newly provisioned merchant uses its own routing, Jèko emulator and signed receiver", async ({
      page,
    }) => {
      test.setTimeout(50000);
      await register(page, example(), "Rania Diallo");
      await input(page, "organizationName").fill("Atelier Horizon");
      await input(page, "merchantName").fill("Maison Riviera");
      await button(page, "Créer mon espace").click();
      await expect(page.locator(".scope")).toContainText("Maison Riviera");
      if (process.env.PAYRAKO_E2E_CREDENTIALS === "1") {
        await button(page, "Développeurs").click();
        await tab(page, "Coffre PSP").click();
        await button(page, "Configurer Jèko").click();
        await input(page, "password").fill(password);
        await submit(page).click();
        await expect(button(page, "Remplacer Jèko")).toBeVisible();
      }
      await button(page, "Connecteurs").click();
      await page.getByLabel("Rechercher un PSP").fill("Jèko");
      await button(page, "Connecter").click();
      await button(page, "Configurer le routage").click();
      const select = (name, value) =>
        page.getByRole("combobox", { name, exact: true }).selectOption(value);
      await select("Ajouter un PSP", "jeko");
      await button(page, "Publier la règle").click();
      await expect(
        page.locator(".ruleCards").getByRole("status"),
      ).toContainText("Version publiée");
      await button(page, "Paiements").click();
      await button(page, "Nouvelle opération").click();
      await select("Parcours de paiement", "jeko");
      await select("Opérateur", "mtn");
      await page.getByLabel("Numéro de test").fill("+2250700000000");
      await page.getByRole("button", { name: /Lancer la simulation/ }).click();
      await expect(page.getByRole("dialog").locator(".timeline")).toContainText(
        "Réussie",
        { timeout: 16000 },
      );
      await button(page, "Fermer").click();
      await button(page, "Activité").click();
      await expect(page.locator(".activity tbody tr").first()).toContainText(
        "Livré",
        { timeout: 12000 },
      );
      // A personal session cannot be used to enter the local real-money workspace.
      const response = await page.request.post(testBase + "/jeko/access", {
        headers: { Origin: testBase, "X-Payrako-Intent": "merchant-trial" },
        data: { action: "state" },
      });
      expect([403, 404]).toContain(response.status());
      if (process.env.PAYRAKO_E2E_CREDENTIALS === "1") {
        await button(page, "Développeurs").click();
        await tab(page, "Coffre PSP").click();
        await expect(page.getByText(/Dernier usage/)).toBeVisible();
        await button(page, "Supprimer Jèko").click();
        await input(page, "password").fill(password);
        await submit(page).click();
        await expect(button(page, "Configurer Jèko")).toBeVisible();
      }
    });
  }
}
