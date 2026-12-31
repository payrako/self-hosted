const { randomUUID, randomBytes } = require("node:crypto");
const { liveRuntime, startLive } = require("/app/dist/bootstrap/live.js");
const { liveJeko } = require("/app/dist/psp/jeko/live.js");
if (process.env.PAYRAKO_ENV !== "live-fixture") throw Error("offline only");
const store = { id: randomUUID(), name: "Atelier Plateau" };
const ledger = new Map();
const adapter = liveJeko(async (url, init) => {
  if (
    init.headers["X-API-KEY-ID"] !== "fixture-id" ||
    init.headers["X-API-KEY"] !== "fixture-only"
  )
    return Response.json({}, { status: 401 });
  if (url.pathname === "/partner_api/stores") return Response.json([store]);
  if (init.method === "POST") {
    const data = JSON.parse(init.body),
      direct = data.paymentDetails.data;
    if (
      !direct.forceProviderDirect ||
      data.storeId !== store.id ||
      data.amountCents !== 10000 ||
      direct.payerPhone !== "+2250700000000" ||
      direct.paymentMethod !== "mtn"
    )
      throw Error("unexpected request");
    const row = {
      id: randomUUID(),
      type: "redirect",
      reference: data.reference,
      storeId: store.id,
      status: "pending",
      paymentMethod: "mtn",
    };
    ledger.set(row.id, row);
    return Response.json(
      { ...row, redirectUrl: "https://pay.jeko.africa/not-an-operator" },
      { headers: { "Retry-After": "120" } },
    );
  }
  const row = ledger.get(url.pathname.split("/").at(-1));
  return row ? Response.json(row) : Response.json({}, { status: 404 });
});
const {
  liveStripe,
} = require("/app/dist/modules/connectors/infrastructure/live-stripe.js");
const {
  liveAdyen,
} = require("/app/dist/modules/connectors/infrastructure/live-adyen.js");
const stripeAccount = "acct_AtelierHorizon";
const merchantAccount = "AtelierHorizon";
// An offline test key can discover the account. Its subsequent capability checks fail.
const discovered = new Set();
const refunds = new Map();
const disputes = new Map();
const stripe = liveStripe(async (url, init) => {
  const header = init.headers.Authorization;
  if (url.pathname === "/v1/account" && header.endsWith("Offline")) {
    if (discovered.has(header)) return Response.json({}, { status: 503 });
    discovered.add(header);
  }
  if (url.pathname === "/v1/account")
    return Response.json({
      id: stripeAccount,
      object: "account",
      charges_enabled: true,
    });
  if (
    url.pathname === "/v1/checkout/sessions" &&
    url.searchParams.has("payment_intent")
  ) {
    const intent = url.searchParams.get("payment_intent"),
      row = ledger.get("cs_live_" + intent.slice(3));
    if (!row) throw Error("Unknown intent");
    return Response.json({
      object: "list",
      has_more: false,
      data: [
        {
          ...row,
          status: "complete",
          payment_status: "paid",
          payment_intent: intent,
          url: null,
        },
      ],
    });
  }
  if (url.pathname.startsWith("/v1/disputes/")) {
    const id = url.pathname.split("/")[3],
      suffix = id.slice(3),
      row = ledger.get("cs_live_" + suffix);
    if (!row) throw Error("Unknown session");
    const intent = "pi_" + suffix,
      charge = "ch_" + suffix;
    const obj = disputes.get(id) ?? {
      object: "dispute",
      id,
      livemode: true,
      charge,
      amount: 99,
      currency: row.currency,
      payment_intent: intent,
      reason: "fraudulent",
      status: "needs_response",
      evidence_details: {
        due_by: Math.floor(Date.now() / 1000) + 86400,
        has_evidence: false,
        past_due: false,
        submission_count: 0,
      },
    };
    disputes.set(id, obj);
    if (init.method === "GET")
      return Response.json({
        ...obj,
        charge: {
          object: "charge",
          id: charge,
          paid: true,
          livemode: true,
          captured: true,
          currency: row.currency,
          payment_intent: intent,
          amount_captured: row.amount_total,
        },
      });
    if (obj.status !== "needs_response") throw Error("Duplicate response");
    const form = new URLSearchParams(init.body);
    if (url.pathname.endsWith("/close")) obj.status = "lost";
    else if (
      form.get("submit") === "true" &&
      form.get("evidence[uncategorized_text]")
    )
      obj.status = "under_review";
    else throw Error("Invalid response");
    return Response.json(obj);
  }
  const forCharge = (charge) =>
    [...refunds.values()].filter((r) => r.charge === charge);
  const total = (charge) => forCharge(charge).reduce((n, r) => n + r.amount, 0);
  if (url.pathname === "/v1/refunds") {
    if (init.method === "GET")
      return Response.json({
        object: "list",
        data: forCharge(url.searchParams.get("charge")),
      });
    const x = new URLSearchParams(init.body);
    const key = init.headers["Idempotency-Key"];
    const charge = x.get("charge");
    const row = ledger.get("cs_live_" + charge?.slice(3));
    const amount = Number(x.get("amount"));
    if (
      !row ||
      !charge.startsWith("ch_") ||
      x.get("metadata[payrako_refund]") !== key ||
      x.get("metadata[payrako_id]") !== row.client_reference_id ||
      !Number.isSafeInteger(amount) ||
      amount < 1
    )
      throw Error("Unexpected refund");
    if (!refunds.has(key)) {
      if (total(charge) + amount > row.amount_total)
        return Response.json({}, { status: 400 });
      refunds.set(key, {
        object: "refund",
        id: "re_" + key.replaceAll("-", ""),
        amount,
        currency: row.currency,
        charge,
        metadata: { payrako_refund: key, payrako_id: row.client_reference_id },
        status: "succeeded",
      });
    }
    return Response.json(refunds.get(key));
  }
  if (init.method === "GET") {
    const id = url.pathname.split("/").at(-1);
    if (url.pathname.startsWith("/v1/refunds/"))
      return Response.json(
        [...refunds.values()].find((r) => r.id === id) ?? {},
      );
    const row = ledger.get(id);
    if (!row) throw Error("No session");
    const charge = "ch_" + id.slice(8),
      intent = "pi_" + id.slice(8);
    return Response.json({
      ...row,
      payment_intent:
        row.customer && url.searchParams.get("expand[]") === "payment_intent"
          ? {
              id: intent,
              object: "payment_intent",
              customer: row.customer,
              payment_method: "pm_fixture",
              amount_received: row.amount_total,
              livemode: true,
              status: "succeeded",
              currency: row.currency,
              setup_future_usage: "off_session",
            }
          : url.searchParams.get("expand[]") === "payment_intent.latest_charge"
            ? {
                id: intent,
                status: "succeeded",
                latest_charge: {
                  object: "charge",
                  id: charge,
                  paid: true,
                  livemode: true,
                  captured: true,
                  disputed: false,
                  currency: row.currency,
                  amount_captured: row.amount_total,
                  amount_refunded: total(charge),
                  payment_intent: intent,
                },
              }
            : undefined,
      status: "complete",
      payment_status: "paid",
      url: null,
    });
  }
  const form = new URLSearchParams(init.body);
  // The synthetic session lets the offline webhook fixture echo the same
  // attempt metadata submitted by the connector without reading the database.
  const id =
    "cs_live_" + form.get("metadata[payrako_attempt]").replaceAll("-", "");
  const row = {
    id,
    object: "checkout.session",
    mode: "payment",
    livemode: true,
    metadata: {
      payrako_attempt: form.get("metadata[payrako_attempt]"),
      payrako_account: form.get("metadata[payrako_account]"),
    },
    ...(form.get("payment_intent_data[setup_future_usage]") === "off_session"
      ? { customer: "cus_fixture" }
      : {}),
    client_reference_id: form.get("client_reference_id"),
    amount_total: Number(form.get("line_items[0][price_data][unit_amount]")),
    currency: form.get("line_items[0][price_data][currency]"),
    status: "open",
    payment_status: "unpaid",
    url: "https://checkout.stripe.com/c/pay/" + id,
  };
  ledger.set(id, row);
  return Response.json(row);
});
const adyen = liveAdyen(async (url, init) => {
  if (init.method === "GET") {
    const row = ledger.get(url.pathname.split("/").at(-1));
    if (!row) throw Error("No link");
    return Response.json({ ...row, status: "completed" });
  }
  const data = JSON.parse(init.body);
  if (data.merchantAccount !== merchantAccount)
    throw Error("unexpected account");
  if (url.pathname.endsWith("/paymentMethods"))
    return Response.json({ paymentMethods: [{ type: "scheme" }] });
  const id = "PL" + randomUUID().replaceAll("-", "");
  const row = {
    ...data,
    id,
    status: "active",
    url: "https://eu.adyen.link/" + id,
  };
  ledger.set(id, row);
  return Response.json(row);
});
const {
  liveReceiver,
} = require("/app/dist/modules/webhooks/infrastructure/live-http.js");
const receiver = liveReceiver(
  async () => ["93.184.216.34"],
  async (url, ip, body, headers) => {
    if (
      url.href !== "https://shop.example/webhooks/payrako" ||
      ip !== "93.184.216.34" ||
      JSON.parse(body).id !== headers["webhook-id"]
    )
      return { code: 403 };
    return { code: 204, ack: headers["webhook-id"] };
  },
);
const {
  readers,
} = require("/app/dist/modules/statement-sync/infrastructure/readers.js");
const feeds = readers(async (url, headers) => {
  if (
    url.origin === "https://thirdparty.qonto.com" &&
    url.pathname === "/v2/transactions"
  ) {
    if (!headers.Authorization?.startsWith("fixture:ready-"))
      return { status: 401, body: "" };
    const tx = {
      bank_account_id: url.searchParams.get("bank_account_id"),
      id: "04c36c2e-d972-4064-a036-391ad50631c8",
      amount_cents: 8800,
      currency: "EUR",
      side: "credit",
      reference: "TRACE-7",
      status: "completed",
      settled_at: new Date(Date.now() - 86400000).toISOString(),
    };
    return {
      status: 200,
      body: JSON.stringify({
        transactions: [tx],
        meta: { current_page: 1, total_count: 1, next_page: null },
      }),
    };
  }

  if (
    url.origin !== "https://reports.example.org" ||
    url.pathname !== "/credits" ||
    !headers.Authorization?.startsWith("Bearer ")
  )
    return { status: 403, body: "" };
  if (url.searchParams.get("sequence") !== "1")
    return { status: 204, body: "" };
  const csv =
    "entry_id,booked_on,currency,amount,reference\nBANK-SYNC," +
    new Date().toISOString().slice(0, 10) +
    ",XOF,98,TR-FEED";
  return { status: 200, body: JSON.stringify({ sequence: 1, csv }) };
});
const {
  senders,
} = require("/app/dist/modules/notifications/infrastructure/providers.js");
const alerts = senders(async (url, init) => {
  if (init.redirect !== "error") throw Error("unexpected transport");
  if (
    url === "https://api.resend.com/emails" &&
    init.headers["Idempotency-Key"]
  ) {
    if (JSON.parse(init.body).text.includes("Test des alertes"))
      return Response.json({}, { status: 401 });
    // Use the outbox UUID as the provider reference only in this isolated fixture.
    return Response.json({ id: init.headers["Idempotency-Key"].slice(-36) });
  }
  if (url === "https://api.djosend.com/api/v1/messages") {
    const data = JSON.parse(init.body);
    if (
      !init.headers["x-api-key"] ||
      !init.headers["Idempotency-Key"] ||
      data.channel !== "sms" ||
      !data.senderNameId ||
      !data.body ||
      data.to !== "+12025550192"
    )
      return Response.json({}, { status: 400 });
    return Response.json(
      {
        success: true,
        data: {
          id: init.headers["Idempotency-Key"].slice(-36),
          channel: "sms",
          status: "queued",
        },
      },
      { status: 202 },
    );
  }
  if (url === "https://api.brevo.com/v3/transactionalSMS/send")
    return Response.json({ messageId: 814 }, { status: 201 });
  if (url === "https://api.brevo.com/v3/smtp/email")
    return Response.json({ messageId: randomUUID() }, { status: 201 });
  if (url.startsWith("https://api.twilio.com/")) {
    const callback = new URLSearchParams(init.body).get("StatusCallback");
    if (
      callback &&
      !callback.startsWith("https://alerts.example.org/hooks/alerts/twilio/")
    )
      throw Error("invalid callback");
    const session = callback?.split("/").at(-1) ?? randomUUID();
    return Response.json(
      { sid: "SM" + session.replaceAll("-", ""), status: "queued" },
      { status: 201 },
    );
  }
  throw Error("offline fixture");
});
const runtime = liveRuntime(
  [adapter, stripe, adyen],
  process.env.PAYRAKO_LIVE_KEYS,
  1000,
  1000,
  async (job) =>
    job.message.type === "payment.pending" && job.replays === 0
      ? { code: null, reason: "blocked" }
      : receiver(job),
  feeds,
  alerts,
  () => "482615",
  undefined,
  {
    enabled: () => true,
    dailyLimit: 100,
    refunds: () => true,
    disputes: () => true,
    billing: () => true,
    subscriptions: () => true,
    intentKey: randomBytes(32).toString("hex"),
    checkout: {
      origin: "https://pay.example.org",
      secret: randomBytes(32).toString("hex"),
      urls: {},
    },
  },
);
startLive(runtime, 4603, "0.0.0.0", false).then(() => {
  setInterval(() => runtime.reconcile(), 750);
  setInterval(() => runtime.collectStatements(), 750);
  setInterval(() => runtime.checkCases(), 1000);
  setInterval(() => runtime.deliverAlerts(), 750);
  setInterval(() => runtime.sendNotices(), 750);
  setInterval(() => runtime.deliver(), 750);
});
