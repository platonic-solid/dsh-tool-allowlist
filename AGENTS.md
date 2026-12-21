# AGENTS.md — dsh-tool-allowlist

Machine-readable summary for AI agents.

## What this is

- **Kind:** DeepSeek Harness (dsh) host plugin — Node ESM, no runtime deps.
- **Package:** `dsh-tool-allowlist` v0.1.1 · MIT · engines `dsh >= 0.2.1-rc.5`
- **Does:** calls `tools.restrict({ allow, deny })` on an Agent's own scope when
  its current provider/model matches the first configured rule; lifts the mask
  when the route changes. Keeps the cached prompt prefix small and avoids
  provider schema-size rejections.
- **Injects:** `tools`, `agents` (see `export const inject`).
- **Bundle patch:** `cordis.patch.yml` inserts row id `tool-allowlist`, name
  `dsh-tool-allowlist`.

## Config (profile `cordis.patch.yml` row override)

```yaml
- id: tool-allowlist
  name: 'dsh-tool-allowlist'
  config:
    rules:
      - provider: moonshotai      # exact id or prefix*
        model: '*'                # optional; exact or prefix*
        allow: [bash, pwsh, read, write, edit, glob, grep, apply_patch, todo_write]
      - provider: ollama
        allow: [bash, read, write, edit, glob, grep]
        deny: [cua_run_code]      # optional; applied together with allow
```

Semantics:

- `provider`/`model` omitted → match any; `'*'` wildcard; `pattern*` prefix match.
- Rules are tried in order; first match wins.
- `allow` keeps only the listed global tools; `deny` removes the listed ones.
- Unknown names are ignored (filtered against the current global registry).
- Rule with neither `allow` nor `deny` is a no-op.
- Scoped (preset-owned) registrations remain visible; only the inherited global
  catalogue is masked.
- No `rules` config → plugin does nothing.

## Behaviour details (from index.js)

- Reacts to: `agent/created`, `session/event` type `model/selection`, `tools/change`,
  `agent/disposed`.
- `compile()` filters names against the live tool registry: `ctx.tools.getAll()` on
  DSH 0.3+, falling back to the pre-0.3 `ctx.tools.definitions()`; empty filter → null.
- One mask per agent; disposed when route changes or agent disposed.
- Errors from `agent.ctx.tools.restrict` are logged as
  `dsh-tool-allowlist: could not restrict tools for an agent: ...`.
- Rule changes need a profile reload / DSH host restart.

## Install

```sh
dsh plugin --profile desktop add dsh-tool-allowlist
```

## Layout

```
index.js           plugin implementation
test.mjs           regression tests for both registry API generations (`npm test`)
cordis.patch.yml   bundle layer (insert row "tool-allowlist")
README.md          rationale + config
docs/diagram-allowlist.svg   before/after + flow diagram
docs/screenshot-config.png   example rule card
icon.svg / icon.png repo icon
EXPLAINER.md       plain-English explainer
```

## Evidence for the rationale

- 7-tool preset in a profile with MCP/REA/CAD bundles: **378 tools, ~803 KB JSON,
  ~230k tokens** sent on every request.
- Providers that bill cached input per token (Moonshot/Kimi) make that prefix a
  fixed session cost; an oversized schema can trigger a 400.

## Limits / constraints for agents

- Workaround for presets not hiding globally registered tools; prefer native
  DSH per-preset scoping if/when available.
- Does not modify preset-owned (scoped) tools or other routes/agents.
