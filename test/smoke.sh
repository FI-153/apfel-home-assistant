#!/bin/bash
# Lightweight end-to-end check for the CLI + launcher, no Homebrew involved.
# Does NOT start apfel; stops at the point the launcher would exec it.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"

TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

export APFEL_HA_CONF="$TMP/conf"
unset APFEL_MCP APFEL_MCP_TIMEOUT

CLI="$REPO_ROOT/bin/apfel-home-assistant"
LAUNCHER="$REPO_ROOT/libexec/apfel-home-assistant-run"
fail() { echo "FAIL: $*" >&2; exit 1; }

echo "== help"
grep -q "Usage: apfel-home-assistant" <<<"$("$REPO_ROOT/bin/apfel-home-assistant" --help)"

echo "== setup"
"$REPO_ROOT/bin/apfel-home-assistant" setup >/dev/null
grep -q '^HOST=0.0.0.0$' "$APFEL_HA_CONF"
grep -qE '^PORT=[0-9]+$' "$APFEL_HA_CONF"
grep -qE '^TOKEN=[0-9a-f]{64}$' "$APFEL_HA_CONF"
[[ "$(stat -f "%Lp" "$APFEL_HA_CONF")" = "600" ]]

echo "== setup refuses to overwrite"
if "$REPO_ROOT/bin/apfel-home-assistant" setup 2>/dev/null; then
  echo "FAIL: setup should refuse without --force" >&2
  exit 1
fi

token_of() { awk -F= '/^TOKEN=/{print $2}' "$1"; }

echo "== setup --force overwrites"
OLD_TOKEN="$(token_of "$APFEL_HA_CONF")"
"$REPO_ROOT/bin/apfel-home-assistant" setup --force >/dev/null
NEW_TOKEN="$(token_of "$APFEL_HA_CONF")"
[[ "$OLD_TOKEN" != "$NEW_TOKEN" ]]

echo "== show-config"
SHOW_CONFIG_OUT="$("$REPO_ROOT/bin/apfel-home-assistant" show-config)"
grep -q "apple-foundationmodel" <<<"$SHOW_CONFIG_OUT"
grep -q "Extended OpenAI Conversation" <<<"$SHOW_CONFIG_OUT" \
  || { echo "FAIL: show-config output missing 'Extended OpenAI Conversation'" >&2; exit 1; }

echo "== rotate-token"
BEFORE="$(token_of "$APFEL_HA_CONF")"
"$REPO_ROOT/bin/apfel-home-assistant" rotate-token >/dev/null
AFTER="$(token_of "$APFEL_HA_CONF")"
[[ "$BEFORE" != "$AFTER" ]]

echo "== launcher execs apfel with config"
mkdir -p "$TMP/bin"
export APFEL_STUB_OUT="$TMP/apfel-args"
cat >"$TMP/bin/apfel" <<'STUB'
#!/bin/bash
{
  echo "ARGS=$*"
  echo "HOST=$APFEL_HOST"
  echo "PORT=$APFEL_PORT"
  echo "TOKEN=$APFEL_TOKEN"
  echo "MCP=${APFEL_MCP:-}"
  echo "MCP_TIMEOUT=${APFEL_MCP_TIMEOUT:-}"
} >"$APFEL_STUB_OUT"
STUB
chmod +x "$TMP/bin/apfel"

PATH="$TMP/bin:$PATH" "$REPO_ROOT/libexec/apfel-home-assistant-run"

args_of() { awk -F= '/^ARGS=/{print $2}' "$1"; }
host_of() { awk -F= '/^HOST=/{print $2}' "$1"; }
port_of() { awk -F= '/^PORT=/{print $2}' "$1"; }

[[ "$(args_of "$APFEL_STUB_OUT")" = "--serve --permissive" ]]
[[ "$(host_of "$APFEL_STUB_OUT")" = "$(host_of "$APFEL_HA_CONF")" ]]
[[ "$(port_of "$APFEL_STUB_OUT")" = "$(port_of "$APFEL_HA_CONF")" ]]
[[ "$(token_of "$APFEL_STUB_OUT")" = "$(token_of "$APFEL_HA_CONF")" ]]

mcp_of() { awk -F= '/^MCP=/{print $2}' "$1"; }
mcp_timeout_of() { awk -F= '/^MCP_TIMEOUT=/{print $2}' "$1"; }
[[ -z "$(mcp_of "$APFEL_STUB_OUT")" ]] || fail "launcher attached web search while it is off"

# A brew stub logs its calls; `install` drops an apfel-mcp stub into $MCP_STUB_DIR
# unless BREW_STUB_FAIL=1. The restricted PATH hides any real apfel-mcp on this machine.
export BREW_CALLS="$TMP/brew-calls" MCP_STUB_DIR="$TMP/mcpbin"
mkdir -p "$MCP_STUB_DIR"
cat >"$TMP/bin/brew" <<'STUB'
#!/bin/bash
echo "$*" >>"$BREW_CALLS"
if [[ "$1" = install ]]; then
  [[ "${BREW_STUB_FAIL:-0}" = 1 ]] && exit 1
  printf '#!/bin/bash\n' >"$MCP_STUB_DIR/apfel-mcp-search-and-fetch"
  chmod +x "$MCP_STUB_DIR/apfel-mcp-search-and-fetch"
fi
exit 0
STUB
chmod +x "$TMP/bin/brew"
TEST_PATH="$TMP/bin:$MCP_STUB_DIR:/usr/bin:/bin:/usr/sbin:/sbin"

echo "== web-search on installs apfel-mcp when missing"
: >"$BREW_CALLS"
WS_OUT="$(PATH="$TEST_PATH" "$CLI" web-search on)"
grep -qx 'install arthur-ficial/tap/apfel-mcp' "$BREW_CALLS" || fail "apfel-mcp not installed"
grep -qx 'services restart apfel-home-assistant' "$BREW_CALLS" || fail "service not restarted"
grep -qx 'WEB_SEARCH=1' "$APFEL_HA_CONF" || fail "WEB_SEARCH=1 not written"
grep -q 'https://fi-153.github.io/apfel-home-assistant/' <<<"$WS_OUT" || fail "page URL not printed"
[[ "$(stat -f "%Lp" "$APFEL_HA_CONF")" = "600" ]] || fail "conf mode changed"

echo "== web-search on skips the install when apfel-mcp is present"
: >"$BREW_CALLS"
PATH="$TEST_PATH" "$CLI" web-search on >/dev/null
if grep -q '^install' "$BREW_CALLS"; then fail "installed apfel-mcp twice"; fi
[[ "$(grep -c '^WEB_SEARCH=' "$APFEL_HA_CONF")" = 1 ]] || fail "duplicate WEB_SEARCH lines"

echo "== web-search off"
: >"$BREW_CALLS"
PATH="$TEST_PATH" "$CLI" web-search off >/dev/null
grep -qx 'WEB_SEARCH=0' "$APFEL_HA_CONF" || fail "WEB_SEARCH=0 not written"
grep -qx 'services restart apfel-home-assistant' "$BREW_CALLS" || fail "service not restarted"

echo "== web-search on leaves the conf alone when the install fails"
rm "$MCP_STUB_DIR/apfel-mcp-search-and-fetch"
if WS_ERR="$(PATH="$TEST_PATH" BREW_STUB_FAIL=1 "$CLI" web-search on 2>&1 >/dev/null)"; then
  fail "web-search on should fail when brew install fails"
fi
grep -qx 'WEB_SEARCH=0' "$APFEL_HA_CONF" || fail "conf changed after a failed install"
grep -q 'brew trust --formula arthur-ficial/tap/apfel-mcp' <<<"$WS_ERR" || fail "trust hint missing"

echo "== web-search rejects an unknown argument"
rc=0; PATH="$TEST_PATH" "$CLI" web-search maybe >/dev/null 2>&1 || rc=$?
[[ $rc = 2 ]] || fail "expected exit 2, got $rc"

echo "== setup --force keeps WEB_SEARCH"
PATH="$TEST_PATH" "$CLI" web-search on >/dev/null
"$CLI" setup --force >/dev/null
grep -qx 'WEB_SEARCH=1' "$APFEL_HA_CONF" || fail "setup --force dropped WEB_SEARCH"

echo "== rotate-token reminds about the web_search block"
grep -q 'web_search' <<<"$("$CLI" rotate-token)" || fail "rotate-token did not mention web_search"

echo "== setup --force keeps one WEB_SEARCH line from a conf with duplicates"
echo 'WEB_SEARCH=0' >>"$APFEL_HA_CONF"
echo 'WEB_SEARCH=1' >>"$APFEL_HA_CONF"
"$CLI" setup --force >/dev/null
[[ "$(grep -c '^WEB_SEARCH=' "$APFEL_HA_CONF")" = 1 ]] || fail "duplicate WEB_SEARCH lines kept"
grep -qx 'WEB_SEARCH=1' "$APFEL_HA_CONF" || fail "last WEB_SEARCH value not kept"
if grep -qx '[01]' "$APFEL_HA_CONF"; then fail "bare value line in conf"; fi

echo "== web-search on refuses to run before setup"
cp "$APFEL_HA_CONF" "$TMP/conf.bak"
set_token_empty() { awk '/^TOKEN=/{print "TOKEN="; next} {print}' "$TMP/conf.bak" >"$APFEL_HA_CONF"; }
set_token_empty
: >"$BREW_CALLS"
if PATH="$TEST_PATH" "$CLI" web-search on >/dev/null 2>&1; then fail "web-search on ran without a token"; fi
[[ ! -s "$BREW_CALLS" ]] || fail "brew called before setup"
cp "$TMP/conf.bak" "$APFEL_HA_CONF"

echo "== launcher attaches web search when it is on"
PATH="$TEST_PATH" "$LAUNCHER"
[[ "$(mcp_of "$APFEL_STUB_OUT")" = "$MCP_STUB_DIR/apfel-mcp-search-and-fetch" ]] || fail "APFEL_MCP not set"
[[ "$(mcp_timeout_of "$APFEL_STUB_OUT")" = 30 ]] || fail "APFEL_MCP_TIMEOUT not 30"

echo "== launcher starts without web search when apfel-mcp is missing"
rm "$MCP_STUB_DIR/apfel-mcp-search-and-fetch"
L_ERR="$(PATH="$TEST_PATH" "$LAUNCHER" 2>&1 >/dev/null)"
[[ -z "$(mcp_of "$APFEL_STUB_OUT")" ]] || fail "APFEL_MCP set without apfel-mcp"
grep -q 'web-search on' <<<"$L_ERR" || fail "launcher warning missing"

echo "== launcher rejects missing conf"
rm "$APFEL_HA_CONF"
if "$REPO_ROOT/libexec/apfel-home-assistant-run" 2>/dev/null; then
  echo "FAIL: launcher should reject missing conf" >&2
  exit 1
fi

echo "== all smoke checks passed"
