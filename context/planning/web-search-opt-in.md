# Plan: Opt-in Web Search on the Mac

> **Date**: 2026-12-17
> **Scope**: A switch that attaches apfel-mcp's search tool to the apfel server, and the CLI command that turns it on and off.
> **Prerequisite**: None. `configuration-page.md` depends on this plan.

---

## Context

apfel has no built-in web search. It can attach MCP tool servers with `--mcp` (or `APFEL_MCP`), and
the Homebrew formula `arthur-ficial/tap/apfel-mcp` ships `apfel-mcp-search-and-fetch`, a DuckDuckGo
search plus page fetch tool. apfel adds MCP tools only to requests that carry no client tools, and
then runs them by itself.

So once the tool is attached, **every request without tools can search**. That includes the README's
"Chat only" mode. A web search entry in Home Assistant's Functions field alone is therefore not an opt-in.
The server has to attach the tool only when the user turns search on.

Verified on 2026-12-16/17 with a scratch apfel 1.20.0 server and apfel-mcp 0.2.1:

- A device-control request (with client tools) keeps only its own tools: in_scope=2.
- A request without tools runs `search` by itself and answers in 4–5 s.
- When the Mac is offline, the tool returns `isError: true` with `search failed: [Errno 8] …` in about 2 s, and apfel still returns HTTP 200.
- The default MCP timeout of 5 s is too short for a search plus a page fetch. 30 s works.
- Homebrew 7 refuses to install from an untrusted tap. `brew trust --formula arthur-ficial/tap/apfel-mcp` fixes this for apfel-mcp only.

---

## Overview

```
apfel-home-assistant web-search on
  ├─ apfel-mcp-search-and-fetch on PATH?  no → brew install arthur-ficial/tap/apfel-mcp
  ├─ conf: WEB_SEARCH=1
  └─ brew services restart apfel-home-assistant

brew services → libexec/apfel-home-assistant-run
  ├─ source conf
  ├─ WEB_SEARCH=1 and tool found → export APFEL_MCP=<tool path>, APFEL_MCP_TIMEOUT=30
  └─ exec apfel --serve --permissive
```

---

## Design

**Conf key.** `WEB_SEARCH=1` means on. A missing key or any other value means off, so existing confs
and the formula's default conf need no change.

**CLI: `apfel-home-assistant web-search on|off`.**

- `on`: requires the conf. If `apfel-mcp-search-and-fetch` is not on PATH, it runs
  `brew install arthur-ficial/tap/apfel-mcp`. If that fails, it prints
  `brew trust --formula arthur-ficial/tap/apfel-mcp` as the likely fix, exits 1, and leaves the conf
  unchanged. Otherwise it writes `WEB_SEARCH=1`, runs `brew services restart apfel-home-assistant`, and
  prints the configuration page URL `https://fi-153.github.io/apfel-home-assistant/`.
- `off`: writes `WEB_SEARCH=0` and restarts the service. apfel-mcp stays installed, and the output says
  `brew uninstall apfel-mcp` removes it.
- Any other argument prints usage and exits 2.
- The CLI does not run `brew trust` itself. Trust is the user's security decision, so the configuration
  page lists it as an explicit install step.
- The CLI does not print the `web_search` YAML. The configuration page is the only copy of it.

**Conf writes.** A new helper, `set_conf_value KEY VALUE`, replaces the line or appends it. Like
`rotate-token` today, it uses mktemp, mode 0600, and mv. `rotate-token` switches to this helper.
`setup` (including `--force`) keeps an existing `WEB_SEARCH`, the same way it keeps `PORT` and `HOST`.

**Changes after the code review.**

- A new helper, `conf_value KEY`, reads the conf with the last line winning, the same as `source`.
  `setup` uses it for TOKEN, PORT, HOST and WEB_SEARCH, so a conf with duplicate lines no longer makes
  `setup --force` write a bare value line, which had crash-looped the launcher.
- `web-search on|off` refuses to run while TOKEN is empty (before `setup`).
- `rotate-token` reminds the user to update the token in the `web_search` function when search is on.
- Not changed: the CLI checks for `apfel-mcp-search-and-fetch` on the user's PATH, while the service
  sees only `$(brew --prefix)/bin`. This matters only when apfel-mcp was installed outside Homebrew.
- Not part of this feature, but fixed with it: `port_is_ours` and two smoke checks used
  `… | grep -q` under pipefail (shellcheck SC2337). They now use process substitution or here-strings.

**Launcher.** When `WEB_SEARCH=1`, it looks up `apfel-mcp-search-and-fetch` with `command -v`. The
service PATH already includes `$(brew --prefix)/bin`. If it finds the tool, it exports `APFEL_MCP` and
`APFEL_MCP_TIMEOUT=30`. If not, it writes a warning to stderr (the service log) and starts without
search, so chat and device control keep working.

**Formula.** No new dependency. The caveats get one line: optional web search, `apfel-home-assistant web-search on`.

**Docs.** The README's Configuration section lists `web-search on|off`. CLAUDE.md lists the command and
the launcher behaviour.

---

## Edge Cases & Constraints

- Bash 3.2, `set -euo pipefail`, shellcheck clean.
- `setup --force` must not turn search off without telling the user. It keeps `WEB_SEARCH`.
- If apfel-mcp is uninstalled while `WEB_SEARCH=1`, the server must still start (launcher warning, no crash loop under `keep_alive`).
- The search modes add about 4–5 s per web answer. DuckDuckGo scraping can be rate-limited, and results can be outdated (one test answered "2026.11" for the latest HA release).
- `stop` together with MCP tools in scope returns HTTP 400. The Home Assistant `web_search` call sends no `stop`.
- The configuration page URL works only after GitHub Pages is on for `main` `/docs`, which is a repo setting the user changes.

## Review Focus

- `setup --force` with `WEB_SEARCH=1` already set → it stays `1`. Smoke test.
- `WEB_SEARCH=1` but the tool is missing → the launcher warns and starts without `APFEL_MCP`. Smoke test with a restricted PATH.
- `brew install` fails (untrusted tap, no network) → exit 1, conf unchanged, trust hint printed. Smoke test with a failing brew stub.
- `web-search on` when the tool is already installed → no `brew install` call. Smoke test.
- An unknown argument (`web-search maybe`) → usage and exit 2. Smoke test.

---

## Implementation Steps

All tests go in `test/smoke.sh`. Stubs in `$TMP/bin`: `brew` logs its arguments to `$TMP/brew-calls`
and, for `install`, creates an `apfel-mcp-search-and-fetch` stub (or exits 1 when `BREW_STUB_FAIL=1`).
The `apfel` stub also records `APFEL_MCP` and `APFEL_MCP_TIMEOUT`.

- [x] Write failing smoke tests: `web-search on` (tool missing → `brew install arthur-ficial/tap/apfel-mcp`, `WEB_SEARCH=1`, `brew services restart apfel-home-assistant`, output contains the page URL), `on` with the tool present (no install call), `on` with a failing install (exit 1, no `WEB_SEARCH=1`, stderr has `brew trust --formula arthur-ficial/tap/apfel-mcp`), `off` (`WEB_SEARCH=0`, restart called), `web-search maybe` (exit 2), and `setup --force` keeps `WEB_SEARCH=1`.
- [x] Write failing launcher tests: default conf → `APFEL_MCP` empty. `WEB_SEARCH=1` with the tool on PATH → `APFEL_MCP=<stub path>`, `APFEL_MCP_TIMEOUT=30`. `WEB_SEARCH=1` with PATH=`$TMP/bin:/usr/bin:/bin` and no tool → starts, `APFEL_MCP` empty, stderr has a warning.
- [x] Run `make test` and confirm that the new checks fail.
- [x] Add `set_conf_value KEY VALUE` to `bin/apfel-home-assistant`, switch `rotate-token` to it, and make `setup` keep `WEB_SEARCH`.
- [x] Add `cmd_web_search on|off` and the usage line to `bin/apfel-home-assistant`.
- [x] Add the `WEB_SEARCH` block to `libexec/apfel-home-assistant-run`.
- [x] Run `make test` and `shellcheck` on the three scripts. All pass.
- [x] Add the caveats line to `packaging/formula.rb.template`. Render it and run `brew audit --strict` the same way CI does.
- [x] Real check: run the launcher against a scratch conf on a scratch port, with the scratch apfel-mcp wrapper on PATH under the name `apfel-mcp-search-and-fetch`. A request without tools must run the search, and a request with tools must not.
- [x] Update the README Configuration section and CLAUDE.md.
- [x] Ask the user before any commit.
