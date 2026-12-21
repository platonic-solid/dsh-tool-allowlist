import test from 'node:test'
import assert from 'node:assert/strict'

import { apply, inject, name } from './index.js'

const RULE = {
  rules: [{
    provider: 'moonshotai',
    allow: ['bash', 'read', 'write', 'apply_patch', 'todo_write', 'not-installed'],
  }],
}

function makeHarness(apiName) {
  const registered = [
    { name: 'bash' }, { name: 'read' }, { name: 'write' }, { name: 'apply_patch' },
    { name: 'todo_write' }, { name: 'mcp__rea__huge' },
  ]
  const restrictions = []
  const listeners = new Map()
  let provider = 'moonshotai'
  const agent = {
    model: { current: () => ({ provider, model: 'kimi-k3.1-pro' }) },
    ctx: {
      tools: {
        restrict: filter => {
          restrictions.push(filter)
          return () => restrictions.push('disposed')
        },
      },
    },
  }
  const registry = apiName === 'getAll'
    ? { getAll: () => registered }
    : { definitions: () => registered }
  const ctx = {
    tools: registry,
    agents: { list: () => [agent] },
    effect: fn => fn(),
    on: (event, callback) => listeners.set(event, callback),
    logger: { warn: () => {} },
  }
  return { ctx, agent, restrictions, listeners, setProvider: next => { provider = next } }
}

for (const apiName of ['getAll', 'definitions']) {
  test(`filters against the tool registry via ${apiName}()`, () => {
    const { ctx, agent, restrictions, listeners, setProvider } = makeHarness(apiName)
    assert.equal(name, 'dsh-tool-allowlist')
    assert.deepEqual(inject, ['tools', 'agents'])

    apply(ctx, RULE)
    assert.equal(restrictions.length, 1)
    assert.deepEqual(restrictions[0].allow, ['bash', 'read', 'write', 'apply_patch', 'todo_write'])
    assert.equal(restrictions[0].allow.includes('not-installed'), false)
    assert.equal(restrictions[0].allow.includes('mcp__rea__huge'), false)

    // The same route/filter is already applied; no duplicate mask.
    listeners.get('agent/created')({ agent })
    assert.equal(restrictions.length, 1)

    // Switching to an unmatched route lifts the mask.
    setProvider('deepseek-account')
    listeners.get('session/event')(null, { type: 'model/selection' })
    assert.ok(restrictions.includes('disposed'))
  })
}
