import { randomBytes } from "node:crypto";
import {
  existsSync,
  readFileSync,
  writeFileSync,
  renameSync,
  lstatSync,
} from "node:fs";

const live = process.argv[3] === "live";
const target = live
  ? process.env.PAYRAKO_LIVE_ENV || ".env.vault-live"
  : process.env.PAYRAKO_VAULT_ENV || ".env.vault";
if (live !== target.startsWith(".env.vault-live"))
  throw Error("Live keyrings require their own file");
const marker = target + ".initialized";
const variable = live ? "PAYRAKO_LIVE_KEYS=" : "PAYRAKO_VAULT_KEYS=";
const fresh = () =>
  randomBytes(8).toString("hex") + ":" + randomBytes(32).toString("hex");
function save(keys, stage) {
  const file = target + ".pending";
  writeFileSync(file, "# " + stage + "\n" + variable + keys.join(",") + "\n", {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
  renameSync(file, target);
}
function read() {
  const file = lstatSync(target);
  if (!file.isFile() || (file.mode & 0o077) !== 0)
    throw Error("Private vault file required (mode 0600)");
  const [comment, line] = readFileSync(target, "utf8").trim().split("\n");
  if (!line?.startsWith(variable)) throw Error("Invalid key file");
  const keys = line.slice(variable.length).split(",");
  if (!keys.every((k) => /^[0-9a-f]{16}:[0-9a-f]{64}$/.test(k)))
    throw Error("Invalid key file");
  return { keys, stage: comment.slice(2) };
}
const action = process.argv[2] ?? "init";
if (!/^\.env\.vault(?:-[\w-]+)?$/.test(target))
  throw Error("Expected a private local .env.vault file");
if (action === "init" && !existsSync(target)) {
  if (existsSync(marker))
    throw Error("Vault file missing. Restore it from your protected backup.");
  writeFileSync(target, "# ready\n" + variable + fresh() + "\n", {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
}
const { keys, stage } = read();
if (!existsSync(marker))
  writeFileSync(marker, "Preserve the private vault keyring.\n", {
    flag: "wx",
    mode: 0o600,
  });
switch (action) {
  case "init":
    break;
  case "prepare":
    if (stage === "ready") save([...keys, fresh()], "prepared");
    else if (!["prepared", "active"].includes(stage))
      throw Error("Unexpected keyring state");
    break;
  case "activate":
    if (stage === "prepared" && keys.length > 1)
      save([keys.at(-1), ...keys.slice(0, -1)], "active");
    else if (stage !== "active") throw Error("Prepare the wrapping key first");
    break;
  case "finish":
    if (stage !== "active") throw Error("No rotation in progress");
    save(keys, "ready");
    break;
  default:
    throw Error("Unknown vault operation");
}
