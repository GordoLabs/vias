#!/bin/sh
# Installs an app's CLI from its GitHub release, on Linux or macOS, after
# checking the archive against the release's checksum (ADR-0010).
#
#   curl -fsSL https://raw.githubusercontent.com/GordoLabs/vias/<platform tag>/core/agent/install/install.sh \
#     | sh -s -- GordoLabs/issue-tracker issues [v1.2.0]
#
# Installs into $INSTALL_DIR, or ~/.local/bin. Needs curl, tar and sha256sum
# or shasum. On Windows, use install.ps1.
set -eu

repo="${1:?usage: install.sh <owner/repo> <binary> [tag]}"
binary="${2:?usage: install.sh <owner/repo> <binary> [tag]}"
tag="${3:-}"
dir="${INSTALL_DIR:-$HOME/.local/bin}"

case "$(uname -s)" in
  Linux) os=unknown-linux-musl ;;
  Darwin) os=apple-darwin ;;
  *) echo "install.sh supports Linux and macOS. On Windows, use install.ps1." >&2; exit 1 ;;
esac
case "$(uname -m)" in
  x86_64 | amd64) arch=x86_64 ;;
  arm64 | aarch64) arch=aarch64 ;;
  *) echo "There is no build of $binary for $(uname -m)." >&2; exit 1 ;;
esac

if [ -z "$tag" ]; then
  # The latest release redirects to its tag.
  tag="$(curl -fsSLI -o /dev/null -w '%{url_effective}' "https://github.com/$repo/releases/latest")"
  tag="${tag##*/}"
fi

name="$binary-$tag-$arch-$os"
base="https://github.com/$repo/releases/download/$tag"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

curl -fsSL -o "$work/$name.tar.gz" "$base/$name.tar.gz"
curl -fsSL -o "$work/SHA256SUMS" "$base/SHA256SUMS"
expected="$(grep "[ *]$name.tar.gz\$" "$work/SHA256SUMS" | cut -d' ' -f1)"
if command -v sha256sum >/dev/null 2>&1; then
  actual="$(sha256sum "$work/$name.tar.gz" | cut -d' ' -f1)"
else
  actual="$(shasum -a 256 "$work/$name.tar.gz" | cut -d' ' -f1)"
fi
if [ -z "$expected" ] || [ "$expected" != "$actual" ]; then
  echo "$name.tar.gz does not match the release's checksum. Nothing was installed." >&2
  exit 1
fi

tar -xzf "$work/$name.tar.gz" -C "$work"
mkdir -p "$dir"
install -m 0755 "$work/$name/$binary" "$dir/$binary"
echo "Installed $("$dir/$binary" --version) in $dir"
case ":$PATH:" in
  *":$dir:"*) ;;
  *) echo "Add $dir to your PATH to run $binary." ;;
esac
