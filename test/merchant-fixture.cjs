// Mounted only in a disposable test container. There is no network transport.
const { merchantJeko } = require("/app/dist/psp/jeko/merchant.js");
const { Trial } = require("/app/dist/merchant-trial/trial.js");
const { LocalJournal } = require("/app/dist/merchant-trial/journal.js");
const { trialServer } = require("/app/dist/bootstrap/merchant-trial.js");
const { randomUUID, randomBytes } = require("node:crypto");
if (process.env.PAYRAKO_ENV !== "merchant-fixture") throw Error("fixture only");
const store = { id: randomUUID(), name: "Atelier fictif" };
let row;
const gateway = merchantJeko(async (url, init) => {
  const key = init.headers["X-API-KEY"];
  if (
    key !== "fake-only-for-browser" ||
    init.headers["X-API-KEY-ID"] !== "fixture-key-id"
  )
    return Response.json({}, { status: 401 });
  if (url.pathname === "/partner_api/stores") return Response.json([store]);
  if (init.method === "POST") {
    const req = JSON.parse(init.body);
    const { paymentMethod, forceProviderDirect } = req.paymentDetails.data;
    if (
      row ||
      req.amountCents !== 10000 ||
      req.storeId !== store.id ||
      paymentMethod !== "mtn" ||
      forceProviderDirect !== true
    )
      throw Error("invalid fixture request");
    row = {
      type: "redirect",
      id: randomUUID(),
      storeId: store.id,
      reference: req.reference,
      paymentMethod,
    };
    return Response.json(
      {
        ...row,
        status: "pending",
        redirectUrl: "https://pay.jeko.africa/blocked",
      },
      { headers: { "Retry-After": "1" } },
    );
  }
  return Response.json({
    ...row,
    status: "success",
    transaction: {
      id: "txn_test",
      status: "success",
      amount: { amount: 10000, currency: "XOF" },
    },
  });
});
trialServer(
  new Trial(new LocalJournal(":memory:", randomBytes(32)), gateway),
  process.env.MERCHANT_TRIAL_TOKEN,
).listen(8080, "0.0.0.0");
