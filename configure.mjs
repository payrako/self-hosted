import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
const settings = {
  POSTGRES_PASSWORD: secret(),
  API_KEY: secret(),
  AUDITOR_KEY: secret(),
  SECOND_KEY: secret(),
  SIGNING_KEY: secret(),
  SECOND_SIGNING_KEY: secret(),
  DASHBOARD_PASSWORD: secret(),
  CHECKOUT_KEY: secret(),
};
writeFileSync(
  ".env",
  Object.entries(settings)
    .map(([name, value]) => name + "=" + value)
    .join("\n") + "\n",
  { mode: 0o600, flag: "wx" },
);
console.log("Created local sandbox credentials in deploy/.env (mode 0600).");
