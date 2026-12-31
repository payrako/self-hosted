#!/usr/bin/env bash
# Usage from the repository root. Fetch only full commit IDs from the public
# projects. No environment file or installation directory enters the context.
set -euo pipefail
cd "$(dirname "$0")/.."
version=$(jq -er '.version | select(test("^[0-9]+\\.[0-9]+\\.[0-9]+$"))' release.json)
case "$(docker info --format '{{.Architecture}}')" in
  aarch64|arm64) arch=arm64 ;;
  x86_64|amd64) arch=amd64 ;;
  *) echo 'Supported architectures: linux/amd64, linux/arm64.' >&2; exit 1 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
for name in core dashboard checkout; do
  ref=$(jq -er --arg name "$name" '.commits[$name] | select(test("^[0-9a-f]{40}$"))' release.json)
  image="payrako/self-hosted-$name:$version"
  if [[ $1 = build ]]; then
    repo="$tmp/$name"
    git init --quiet --bare "$repo"
    git -C "$repo" fetch --quiet --no-tags --depth=1 "https://github.com/payrako/self-hosted-$name.git" "$ref"
    test "$(git -C "$repo" rev-parse FETCH_HEAD)" = "$ref"
    git -C "$repo" archive "$ref" | docker build --label "org.opencontainers.image.revision=$ref" -t "$image" -
  elif [[ $1 = load ]]; then
    if [[ $(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image" 2>/dev/null || true) != "$ref" ]]; then
      digest=$(jq -er --arg arch "$arch" --arg name "$name" '.images[$arch][$name] | select(test("^[a-f0-9]{64}$"))' release.json)
      asset="payrako-$name-linux-$arch.tar.gz"
      curl --fail --show-error --location --proto '=https' --retry 3 -o "$tmp/$asset" "https://github.com/payrako/self-hosted/releases/download/v$version/$asset"
      (cd "$tmp" && printf '%s  %s\n' "$digest" "$asset" | sha256sum -c -)
      docker image load -i "$tmp/$asset"
    fi
  else
    exit 2
  fi
  test "$(docker image inspect --format '{{index .Config.Labels "org.opencontainers.image.revision"}}' "$image")" = "$ref"
  test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = "linux/$arch"
done
