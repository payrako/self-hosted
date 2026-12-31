import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const secret = () => randomBytes(32).toString("hex");
writeFileSync(
  new URL("./.env.merchant", import.meta.url),
  "MERCHANT_TRIAL_TOKEN=" +
    secret() +
    "\nMERCHANT_TRIAL_KEY=" +
    secret() +
    "\n",
  { flag: "wx", mode: 0o600 },
);
console.log(
  "Local merchant test enabled. Keep .env.merchant private and stable. No Jèko credentials have been configured.",
);
