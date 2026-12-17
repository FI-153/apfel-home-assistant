# Plan: Public Configuration Page

> **Date**: 2026-12-17
> **Scope**: A static page on GitHub Pages that turns the user's Mac and chosen mode into install steps and copy-paste blocks for Extended OpenAI Conversation. It replaces the setup blocks in the README.
> **Prerequisite**: `web-search-opt-in.md`, which provides the `web-search on` command that the search modes use.

---

## Context

The README's setup instructions are long. They are split into "Device control" and "Chat only"
sections, with YAML and prompt blocks the user has to pick from and edit by hand. Web search adds two
more modes. The user wants one place that asks a few questions and shows exactly what to run and
paste, and wants the README to point to it with a button.

Decisions made with the user:

- A public page where users enter their own specs. It does not read anything from the Mac.
- Layout A: one page, with the choices at the top and the steps below, updated as soon as a choice changes.
- The README drops its YAML and prompt blocks and gets a "Configure" button that links to the page.
- Chip choices: "M2 or older" and "M3 or newer".
- 4 modes: Chat only, Chat + search, Chat + control, Chat + control + search.

---

## Overview

```
docs/index.html ── loads ──> docs/app.js (ES module)
                               ├─ pure functions: contextWindow, threshold, normalize, functionsYaml, buildSteps
                               └─ init(document): reads the form, renders the steps, wires the copy buttons
test/page.test.mjs ── node --test ──> imports docs/app.js (pure functions only)
GitHub Pages: main /docs → https://fi-153.github.io/apfel-home-assistant/
```

---

## Design

**Inputs.**

- macOS: `26` / `27`.
- Chip: `m2` ("M2 or older") / `m3` ("M3 or newer").
- Memory: `lt12` ("Under 12 GB") / `ge12` ("12 GB or more").
- Mode: `chat`, `chat-search`, `control`, `control-search`.
- Optional IP, port and token, which are trimmed.

The context window is 8192 only for `27` + `m3` + `ge12`, and 4096 otherwise. The threshold is 8000
for 8192 and 4000 for 4096. On macOS 26 the control modes are disabled with "Needs macOS 27". If a
control mode is selected and the user switches to 26, `control` falls back to `chat` and `control-search` to `chat-search`. My call during implementation: this keeps the user's search choice.

**Placeholders.** Empty fields render as `<your-mac-ip>`, `<port>` and `<token>`.

**Privacy.** The page makes no network requests and stores nothing. The token stays in the tab.

**Steps, in order. Each code block has a copy button.**

1. **Install on the Mac.** `brew tap FI-153/tap`, `brew trust --formula fi-153/tap/apfel-home-assistant`,
   `brew install apfel-home-assistant`, `apfel-home-assistant setup`, `brew services start apfel-home-assistant`.
   The search modes add `brew trust --formula arthur-ficial/tap/apfel-mcp` and
   `apfel-home-assistant web-search on`. Homebrew 7 refuses untrusted taps (verified with an empty
   trust list), so the trust lines are required. A note says `setup` prints the Base URL and API key,
   and that Apple Intelligence must be on.
2. **Add the integration.** The menu path, then Base URL `http://<ip>:<port>/v1` and API Key `<token>`.
3. **Options (gear icon).** chat_model `apple-foundationmodel`, Context Threshold `4000|8000`, and
   Use Tools on for the control modes and off for the chat modes.
4. **Prompt Template.** Delete the two default lines. The chat modes then append the three chat lines.
   Copy for both is verbatim from today's README "Device control" and "Chat only" sections.
5. **Functions.** The chat modes get `[]`. `control` gets the `execute_services` block, verbatim from the
   README. `control-search` gets `execute_services` followed by `web_search`, in one block.

The LAN note from the README ("Home Assistant must be able to reach the Mac's IP on the chosen port")
goes under step 2. The search modes get one line on limits: answers come from DuckDuckGo and can be
outdated, and a failed search answers with the fixed sentence below.

**`web_search` entry (exact copy, values filled in):**

```yaml
- spec:
    name: web_search
    description: Search the web for current information, news, and facts.
    parameters:
      type: object
      properties:
        query:
          type: string
          description: The search query
      required:
      - query
  function:
    type: rest
    method: POST
    resource: http://<ip>:<port>/v1/chat/completions
    headers:
      Authorization: Bearer <token>
      Content-Type: application/json
    payload_template: >-
      {{ {"model": "apple-foundationmodel", "max_tokens": 150, "messages": [{"role": "system", "content": "Use the search tool to answer. If the search tool returns an error, reply with exactly SEARCH_FAILED and nothing else."}, {"role": "user", "content": query}]} | tojson }}
    timeout: 60
    value_template: >-
      {% if value_json is defined and value_json.choices is defined %}{% set a = value_json.choices[0].message.content %}{{ "I can't reach the web right now. Check the Mac's internet connection, then try again." if "SEARCH_FAILED" in a else a }}{% else %}Web search is not working. Check the web_search function settings in Home Assistant.{% endif %}
```

**Module interface (`docs/app.js`).**

- `contextWindow({macos, chip, memory}) -> 4096 | 8192`
- `threshold(window) -> 4000 | 8000`
- `normalize(state) -> state` (trims the values, applies the control-mode fallback on 26)
- `functionsYaml(mode, {ip, port, token}) -> string`
- `buildSteps(state) -> Array<{id, title, text, blocks: Array<{label, code}>}>`
- `init(document)`: runs only when `document` exists.

**Changes after the code review.**

- `timeout: 60`, so Home Assistant waits longer than apfel's 30 s MCP timeout plus the answer.
- `value_template` returns "Web search is not working…" when the response has no `choices`, for example a 401 after `rotate-token`.
- A Base URL pasted into the IP field keeps only the host, and fills an empty port.
- The search modes on a 4096-token window show "not tested" and advise exposing few entities. The README says the same.
- The non-search modes tell users to run `web-search off` if they turned search on before.
- Chat + control + search warns that search results reach the model that runs services: do not expose locks, alarms or garage doors.
- README: the privacy claims now name web search as the exception, and Uninstall lists `brew uninstall apfel-mcp`.

**Build.** `docs/index.html` holds the markup and CSS (no external libraries, and light and dark themes
through `prefers-color-scheme`). `docs/app.js` holds the logic. `docs/.nojekyll` stops Jekyll from
processing the `{{ }}` in the blocks. `docs/package.json` (`{"type": "module"}`) lets Node import
`app.js` as an ES module in the tests. Copy uses `navigator.clipboard.writeText`, and a failed copy
selects the block's text instead.

**README.** "Install (Homebrew)" and "Connect to Home Assistant", including both mode subsections, are
replaced by a "Set up" section. It holds a shields.io badge link (`Configure your setup`) to the page, a
one-line description, and the four modes. Requirements, Configuration, Uninstall and the rest stay.

**Tests.** `make test` and the CI smoke job also run `node --test test/*.test.mjs`. The macOS runner images ship Node.

---

## Edge Cases & Constraints

- The page is the only copy of the YAML and prompt text. CLAUDE.md says so.
- The page goes live only after the merge to `main` and after the user turns on GitHub Pages (Settings → Pages → Deploy from branch → `main` `/docs`).
- `file://` previews cannot load ES modules. Preview with `python3 -m http.server -d docs`.
- The `SEARCH_FAILED` marker was tested as `NO_INTERNET` (8/8 offline). The rename is checked again before shipping.
- Home Assistant passed the fixed sentence on in 2 of 4 runs, and the user accepted that.

## Review Focus

- macOS 26 with a control mode selected → `control` falls back to `chat`, and `control-search` to `chat-search`. Node test, plus a headless Chrome check.
- Empty IP, port or token → placeholders, never `undefined`. Node test.
- Values pasted with spaces or newlines from the terminal → trimmed. Node test.
- The generated Functions YAML must parse, and its Jinja must render. One-off check with PyYAML and Jinja2 through `uv run --with`.
- Clipboard API missing → the block's text is selected so the user can press ⌘C. Manual check in the browser.

---

## Implementation Steps

- [x] Write `test/page.test.mjs` with failing tests: `contextWindow` (27/m3/ge12 → 8192; 27/m3/lt12, 27/m2/ge12 and 26/m3/ge12 → 4096), `threshold`, `normalize` (26 + `control` → `chat`, values trimmed), `functionsYaml` (`chat` → `[]`, `control` has `name: execute_services` and no `web_search`, `control-search` has both with `resource: http://10.0.0.5:11435/v1/chat/completions` and `Authorization: Bearer abc`, empty values → placeholders), and `buildSteps` (trust lines, `web-search on` only in search modes, Use Tools on only in control modes, threshold shown, the three chat lines only in chat modes).
- [x] Run `node --test test/` and confirm that it fails.
- [x] Implement the pure functions in `docs/app.js` until the tests pass.
- [x] Build `docs/index.html` (layout A), `init(document)`, the copy buttons and `docs/.nojekyll`.
- [x] Check the generated YAML for all 4 modes with PyYAML and Jinja2 (one-off, through `uv run --with`).
- [x] Recheck the `SEARCH_FAILED` marker against the scratch offline and online servers.
- [x] Preview with `python3 -m http.server -d docs` in Chrome: all 4 modes, the macOS 26 fallback, copy buttons, and dark mode.
- [x] Add `node --test test/` to the Makefile `test` target and to the CI smoke job.
- [x] Replace the README setup sections with the "Set up" button section. Update CLAUDE.md (page, tests, single copy of the YAML).
- [x] Run `make test` and shellcheck. All pass.
- [x] Ask the user before any commit.
- [ ] After the merge to `main`, the user turns on GitHub Pages.
