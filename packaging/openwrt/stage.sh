# Shared OpenWrt payload and service hooks. Sourced by both builders.
# ── data.tar.gz: the installed file tree ─────────────────────────────────────
DATA="$WORK/data"
mkdir -p "$DATA/usr/bin" "$DATA/etc/init.d" "$DATA/etc/sing-box-easy" "$DATA/etc/config"

install -m 755 "$BINARY" "$DATA/usr/bin/sing-box-easy"
install -m 755 "$SCRIPT_DIR/files/sing-box-easy.init" "$DATA/etc/init.d/sing-box-easy"
install -m 644 "$REPO_ROOT/app.yml.example" "$DATA/etc/sing-box-easy/app.yml.example"

# Ship app.yml itself, not just the example.
#
# It is listed in conffiles, and opkg checksums every conffile during install.
# When the file was created by postinst instead of being in the package, that
# checksum step failed noisily:
#
#   file_sha256sum_alloc: Failed to open file /etc/sing-box-easy/app.yml
#
# The install still worked, but the error is alarming and pointless. Shipping
# the file makes conffiles behave as intended: opkg now preserves an edited
# app.yml across upgrades instead of tracking a file it never saw.
install -m 644 "$REPO_ROOT/app.yml.example" "$DATA/etc/sing-box-easy/app.yml"
install -m 644 "$SCRIPT_DIR/files/uci-sing-box-easy" "$DATA/etc/config/sing-box-easy"

# ── LuCI entry (OpenWrt only) ────────────────────────────────────────────────
# A menu item under Services pointing at the panel, so it is reachable the way
# every other OpenWrt service is rather than only by typing host:8080.
#
# These files are inert anywhere LuCI is absent — they are plain data under
# /usr/share and /www that nothing reads unless luci-base is installed — so the
# package stays dependency-free and still installs on a bare OpenWrt.
mkdir -p "$DATA/usr/share/luci/menu.d" \
         "$DATA/usr/share/rpcd/acl.d" \
         "$DATA/www/luci-static/resources/view/sing-box-easy"

install -m 644 "$SCRIPT_DIR/files/luci/menu.d/luci-app-sing-box-easy.json" \
	"$DATA/usr/share/luci/menu.d/luci-app-sing-box-easy.json"
install -m 644 "$SCRIPT_DIR/files/luci/acl.d/luci-app-sing-box-easy.json" \
	"$DATA/usr/share/rpcd/acl.d/luci-app-sing-box-easy.json"
install -m 644 "$SCRIPT_DIR/files/luci/view/sing-box-easy/panel.js" \
	"$DATA/www/luci-static/resources/view/sing-box-easy/panel.js"

mkdir -p "$CONTROL"
# Seed app.yml from the example on first install, then enable + start the
# panel. Starting the panel does NOT start sing-box itself.
cat > "$CONTROL/postinst" <<'EOF'
#!/bin/sh
# app.yml ships in the package now; this only covers an upgrade from a build
# that did not include it.
[ -f /etc/sing-box-easy/app.yml ] || cp /etc/sing-box-easy/app.yml.example /etc/sing-box-easy/app.yml

if [ -z "${IPKG_INSTROOT:-}" ]; then
	# Point the LuCI menu entry at the port the panel actually listens on.
	# app.yml is the single source of truth; UCI only mirrors it for the view.
	if [ -x /sbin/uci ] || command -v uci >/dev/null 2>&1; then
		port=$(sed -n 's/^[[:space:]]*port:[[:space:]]*"\{0,1\}\([0-9]\{1,\}\)"\{0,1\}[[:space:]]*$/\1/p' \
			/etc/sing-box-easy/app.yml 2>/dev/null | head -n 1)
		if [ -n "$port" ]; then
			uci -q set sing-box-easy.main=sing-box-easy
			uci -q set sing-box-easy.main.port="$port"
			uci -q commit sing-box-easy
		fi
	fi

	# Order matters here. LuCI omits any menu entry whose depends.acl is not
	# satisfied, and then caches that decision — so rpcd has to load our new
	# acl.d file BEFORE the menu tree is rebuilt. Clearing the cache first just
	# means LuCI rebuilds it while the ACL is still unknown and bakes in the
	# missing entry, which then survives until the cache is cleared again.
	[ -x /etc/init.d/rpcd ] && /etc/init.d/rpcd reload >/dev/null 2>&1

	# Now drop the cached menu so it is rebuilt with the ACL in place.
	rm -f /tmp/luci-indexcache* /tmp/luci-modulecache/* 2>/dev/null

	/etc/init.d/sing-box-easy enable
	/etc/init.d/sing-box-easy start
fi
exit 0
EOF

cat > "$CONTROL/prerm" <<'EOF'
#!/bin/sh
if [ -z "${IPKG_INSTROOT:-}" ]; then
	/etc/init.d/sing-box-easy stop || true
	/etc/init.d/sing-box-easy disable || true
fi
exit 0
EOF

chmod 755 "$CONTROL/postinst" "$CONTROL/prerm"
