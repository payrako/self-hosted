import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const file = new URL("../release.json", import.meta.url);
const manifest = JSON.parse(readFileSync(file, "utf8"));
const tag = "v" + manifest.version;
const release = JSON.parse(
  execFileSync(
    "gh",
    [
      "release",
      "view",
      tag,
      "--repo",
      "payrako/self-hosted",
      "--json",
      "assets,isDraft",
    ],
    { encoding: "utf8" },
  ),
);
if (!release.isDraft) throw new Error("Expected an unpublished draft");
for (const arch of ["amd64", "arm64"]) {
  const hashes = {};
  for (const app of ["core", "dashboard", "checkout"]) {
    const name = "payrako-" + app + "-linux-" + arch + ".tar.gz";
    const asset = release.assets.find((a) => a.name === name);
    if (!asset?.size || !/^sha256:[a-f0-9]{64}$/.test(asset.digest))
      throw new Error("Missing asset or checksum: " + name);
    hashes[app] = asset.digest.slice(7);
  }
  manifest.images[arch] = hashes;
}
writeFileSync(file, JSON.stringify(manifest, null, 2) + "\n");
