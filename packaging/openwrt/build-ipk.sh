#!/bin/sh
# build-ipk.sh — assemble an OpenWrt .ipk for sing-box-easy without the
# OpenWrt SDK. An ipk is a gzipped tar containing debian-binary,
# control.tar.gz and data.tar.gz, which plain tar/gzip can produce.
#
# Usage:
#   build-ipk.sh <binary> <version> <openwrt-arch> <output-dir>
#
#   binary        path to the (already cross-compiled) sing-box-easy binary
#   version       package version, without leading "v" (e.g. 1.4.0)
#   openwrt-arch  opkg Architecture string (x86_64, aarch64_generic,
#                 arm_cortex-a7, mipsel_24kc, ...)
#   output-dir    directory the finished ipk is written into
#
# The frontend is embedded in the binary (app/webui via go:embed), so the
# package ships no dist directory.
set -eu

BINARY="$1"
VERSION="$2"
ARCH="$3"
OUTDIR="$4"

[ -f "$BINARY" ] || { echo "binary not found: $BINARY" >&2; exit 1; }
case "$VERSION" in
	v*) echo "version must not include the leading 'v': $VERSION" >&2; exit 1 ;;
esac

SCRIPT_DIR=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
REPO_ROOT=$(CDPATH= cd -- "$SCRIPT_DIR/../.." && pwd)
WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

CONTROL="$WORK/control"
. "$SCRIPT_DIR/stage.sh"

INSTALLED_SIZE=$(wc -c < "$DATA/usr/bin/sing-box-easy" | tr -d ' ')

cat > "$CONTROL/control" <<EOF
Package: sing-box-easy
Version: $VERSION
Architecture: $ARCH
Maintainer: SealinGp
Section: net
Priority: optional
Depends: libc
Installed-Size: $INSTALLED_SIZE
Description: Web panel for managing sing-box configurations and lifecycle.
 RESTful API + embedded web UI for sing-box config management,
 subscriptions, and service control. Install sing-box itself via
 'opkg install sing-box' or from the panel.
EOF

# Keep the operator's edits across upgrades. Both files are shipped in
# data.tar.gz so opkg can checksum them at install time.
cat > "$CONTROL/conffiles" <<EOF
/etc/sing-box-easy/app.yml
/etc/config/sing-box-easy
EOF

# ── assemble the ipk ─────────────────────────────────────────────────────────
echo "2.0" > "$WORK/debian-binary"

# --owner/--group=0 requires GNU tar (present on the CI runners this runs on).
tar -C "$CONTROL" --owner=0 --group=0 -czf "$WORK/control.tar.gz" .
tar -C "$DATA" --owner=0 --group=0 -czf "$WORK/data.tar.gz" .

mkdir -p "$OUTDIR"
IPK="$OUTDIR/sing-box-easy_${VERSION}_${ARCH}.ipk"
tar -C "$WORK" --owner=0 --group=0 -czf "$IPK" ./debian-binary ./control.tar.gz ./data.tar.gz

echo "built: $IPK"
