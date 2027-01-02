#!/bin/sh
# Run in Alpine 3.23 (apk-tools 3), as root in a disposable container.
set -eu
BINARY="$1"
VERSION="$2"
ARCH="$3"
OUTDIR="$4"
SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
CONTROL="$WORK/control"
. "$SCRIPT_DIR/stage.sh"

# APK runs distinct hooks on upgrade. Keep the same procd and LuCI setup.
mkdir -p "$OUTDIR"
file="$OUTDIR/sing-box-easy_${VERSION}_${ARCH}.apk"
pkgver=$(printf '%s' "$VERSION" | sed -E 's/-(alpha|beta|rc)\.?/_\1/')
apk mkpkg --files "$DATA" --output "$file" \
  --info "name:sing-box-easy" --info "version:$pkgver-r1" --info "arch:$ARCH" \
  --info "description:Web panel for managing sing-box" --info "depends:libc" \
  --info "url:https://github.com/SealinGp/sing-box-easy" \
  --script "post-install:$CONTROL/postinst" --script "pre-deinstall:$CONTROL/prerm" \
  --script "pre-upgrade:$CONTROL/prerm" --script "post-upgrade:$CONTROL/postinst"
apk verify --allow-untrusted "$file"
