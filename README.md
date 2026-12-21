# dsh-tool-allowlist

> **New here?** Read the [plain-English explainer](EXPLAINER.md) — the big picture, diagrams and screenshots — or the [agent notes](AGENTS.md).

A host plugin for DeepSeek Harness that restricts which global tools each model route can see.
It keeps the cached prompt prefix small (fewer tool schemas = fewer tokens on every request) and
avoids provider-side schema-size rejections on routes that need it.

## Why

DSH bundles register most tools **globally**, and a preset only adds its own scoped tools — it does
not hide the global catalogue. A 7-tool preset in a profile with MCP/REA/CAD bundles installed still
sent **378 tools (~803 KB JSON, ~230k tokens)** to the model on every request. On providers that bill
cached input per token (Moonshot/Kimi, …) that fixed prefix dominates a long session's cost, and a
single oversized schema can make the provider reject the request with a 400.

This plugin calls the public `tools.restrict({ allow, deny })` API on an Agent's own scope when its
current provider/model matches a rule, and lifts the mask when the route changes. Other routes,
presets, and scoped (preset-owned) tools are untouched.

## Install

```sh
dsh plugin --profile desktop add dsh-tool-allowlist
```

## Configure

Add a row override in your profile's `cordis.patch.yml` with `rules`, first match wins:

```yaml
- id: tool-allowlist
  name: 'dsh-tool-allowlist'
  config:
    rules:
      - provider: moonshotai        # exact provider id, or a prefix ending with '*'
        model: '*'                  # optional: exact model id or prefix*
        allow: [bash, pwsh, read, write, edit, glob, grep, apply_patch, todo_write]
      - provider: ollama
        allow: [bash, read, write, edit, glob, grep]
        deny: [cua_run_code]        # optional, applied together with allow
```

- `provider` and `model` may be omitted to match any route; `'*'`/`prefix*` wildcards are supported.
- `allow` keeps only the listed global tools; `deny` removes the listed ones. Unknown names are
  ignored (they may not be registered yet); a rule with neither is a no-op.
- Scoped (preset-owned) tool registrations stay visible — allowed global names only mask the inherited
  global catalogue, as documented on `tools.restrict()`.
- Omitting `rules` (the default bundle mount) does nothing.

## Notes / limits

- Compatibility: DSH 0.3 renamed the tool-catalogue API from
  `ctx.tools.definitions()` to `ctx.tools.getAll()`. The plugin uses `getAll()` when
  present and falls back to `definitions()` on older 0.2.x hosts. No config change is
  needed.
- This is a workaround for presets not hiding globally registered bundle tools. If DSH adds native
  per-preset tool scoping, prefer that.
- Rule changes require reloading the profile / restarting the DSH host.

## License

MIT — see [LICENSE](./LICENSE).
