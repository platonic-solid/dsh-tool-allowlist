# What is this? — dsh-tool-allowlist

**In one sentence:** a **bouncer for the AI's toolbox** — for a given model it
lets through only the tools you named, so you don't pay for hundreds of unused
tool descriptions on every single message.

## The problem, in everyday terms

An AI assistant at DeepSeek Harness gets a list of "tools" it may use (read a
file, run a command, search, …). The list is written into the beginning of
every conversation as a big JSON menu. That menu is part of the **cached prompt
prefix** — the bit the provider re-reads on every request and charges for.

The catch: DSH bundles register their tools *globally*. A preset that only wants
seven tools still ships the menu for **everything installed** — MCP, REA, CAD
bundles and all. In one real profile that came to **378 tools, roughly 803 KB of
JSON, about 230,000 tokens** — repeated on *every* request. On a provider that
bills cached input per token (Moonshot/Kimi, …), that fixed menu can dominate a
long session's cost. And a single oversized tool schema can make the provider
reject a request outright with a 400.

## What the plugin does

It calls DSH's public `tools.restrict({ allow, deny })` on an Agent's own scope
whenever its current provider/model matches a rule — and lifts the mask when
the route changes. Other routes, presets, and preset-owned (scoped) tools are
untouched.

![The bouncer for the tool catalogue](docs/diagram-allowlist.svg)

## Configuration

Add a row override in your profile's `cordis.patch.yml` with `rules`;
**first match wins**:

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

![Example rule configuration](docs/screenshot-config.png)

## Rules, precisely

- `provider` and `model` may be omitted to match any route; `'*'` and `prefix*`
  wildcards are supported.
- `allow` keeps only the listed global tools; `deny` removes the listed ones.
- Unknown names are ignored (they may not be registered yet).
- A rule with neither `allow` nor `deny` is a no-op.
- Scoped (preset-owned) tool registrations stay visible — only the inherited
  global catalogue is masked.
- If an agent switches to a route that matches no rule, the mask is lifted.
- New global tools that appear later (e.g. MCP servers connecting lazily) are
  re-checked.
- Omitting `rules` (the default bundle mount) does nothing.

## Limits, honestly

- This is a workaround: presets in DSH don't hide globally registered bundle
  tools. If DSH adds native per-preset tool scoping, prefer that.
- Rule changes require reloading the profile / restarting the DSH host.
- It does not add tools or change what a preset already provides — it only
  narrows the inherited global list for matching routes.
