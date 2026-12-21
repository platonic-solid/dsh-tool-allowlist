// dsh-tool-allowlist — restrict the inherited global tool catalogue per model route.
//
// Why this exists
// ---------------
// DSH bundles register most of their tools *globally*. A preset's `plugins` list
// only adds scoped tools; it does not hide the global catalogue. A seven-tool
// preset therefore still advertised 378 tools (~803 KB of JSON schema, roughly
// 230k tokens) in a profile with MCP/REA/CAD bundles installed — on every
// request. For providers that bill cached input per token (Moonshot/Kimi, …)
// that fixed prefix dominates the bill, and any single oversized schema can
// even make the provider reject the request outright.
//
// This plugin applies `tools.restrict({ allow, deny })` on an Agent's own scope
// whenever its current route matches a configured rule, and lifts the mask
// when the Agent switches to a route that matches another (or none). Presets,
// scoped registrations and unmatched routes are untouched.
//
// Config (in the plugin's row, see README):
//
//   - id: tool-allowlist
//     name: 'dsh-tool-allowlist'
//     config:
//       rules:
//         - provider: moonshotai          # exact id, or a prefix ending with '*'
//           model: '*'                    # optional: exact id or prefix*
//           allow: [bash, read, write, edit, glob, grep, todo_write]
//         - provider: ollama
//           allow: [bash, read, write, edit, glob, grep]
//           deny: [cua_run_code]          # optional; applied together with allow
//
// `provider`/`model` may be omitted to match any route. Rules are tried in
// order; the first match wins. A rule with neither allow nor deny is a no-op.

export const name = 'dsh-tool-allowlist'
export const inject = ['tools', 'agents']

function matches(pattern, value) {
  if (pattern === undefined || pattern === null) return true
  if (typeof pattern !== 'string' || typeof value !== 'string') return false
  if (pattern === '*') return true
  if (pattern.endsWith('*')) return value.startsWith(pattern.slice(0, -1))
  return pattern === value
}

function normalizeRules(config) {
  const raw = Array.isArray(config?.rules) ? config.rules : []
  return raw.filter(rule => rule && typeof rule === 'object' && (Array.isArray(rule.allow) || Array.isArray(rule.deny)))
}

export function apply(ctx, config = {}) {
  const rules = normalizeRules(config)
  const applied = new Map() // agent -> { signature, dispose }
  let disposed = false

  const selectionOf = agent => {
    const selection = agent.model?.current?.()
    return { provider: selection?.provider, model: selection?.model }
  }

  const ruleFor = selection => rules.find(rule =>
    matches(rule.provider, selection.provider) && matches(rule.model, selection.model))

  // DSH 0.3 renamed ToolRegistry.definitions() to getAll(). Keep supporting
  // both the pre-0.3 and current APIs so the published plugin still works in
  // older profiles.
  const knownToolNames = () => {
    const all = typeof ctx.tools.getAll === 'function'
      ? ctx.tools.getAll()
      : ctx.tools.definitions()
    return new Set(all.map(definition => definition.name))
  }

  // tools.restrict() rejects names that are not in the global registry. Filter
  // both lists against the current global names (registry may still be filling
  // when the first Agent is created).
  const compile = rule => {
    const known = knownToolNames()
    const filter = {}
    if (Array.isArray(rule.allow)) filter.allow = rule.allow.filter(name => known.has(name))
    if (Array.isArray(rule.deny)) {
      const deny = rule.deny.filter(name => known.has(name))
      if (deny.length > 0) filter.deny = deny
    }
    if (filter.allow === undefined && filter.deny === undefined) return null
    return filter
  }

  const sync = agent => {
    if (disposed) return
    const rule = ruleFor(selectionOf(agent))
    const filter = rule === undefined ? null : compile(rule)
    const signature = filter === null ? null : JSON.stringify(filter)
    const current = applied.get(agent)
    if (current !== undefined && current.signature === signature) return
    if (current !== undefined) {
      current.dispose()
      applied.delete(agent)
    }
    if (filter === null) return
    try {
      applied.set(agent, { signature, dispose: agent.ctx.tools.restrict(filter) })
    } catch (error) {
      ctx.logger?.warn?.(`dsh-tool-allowlist: could not restrict tools for an agent: ${String(error)}`)
    }
  }

  const refresh = () => {
    if (disposed) return
    for (const agent of ctx.agents.list()) sync(agent)
  }

  ctx.effect(
    () => () => {
      disposed = true
      for (const entry of applied.values()) entry.dispose()
      applied.clear()
    },
    'dsh-tool-allowlist: masks',
  )

  ctx.on('agent/created', ({ agent }) => {
    sync(agent)
    return undefined
  }, { global: true })
  ctx.on('session/event', (_session, event) => {
    if (event.type === 'model/selection') refresh()
  }, { global: true })
  ctx.on('agent/disposed', ({ agent }) => {
    const entry = applied.get(agent)
    applied.delete(agent)
    entry?.dispose()
  }, { global: true })
  // New global tools may register after an Agent exists (MCP servers connect
  // lazily); recompile so the allowlist picks up names that are now present.
  ctx.on('tools/change', () => refresh(), { global: true })

  refresh()
}
