import { expect, test } from 'bun:test'
import { applyClient, previewText, ruleSetPayload, suggestName } from './model'
import type { RuleSet } from '../routeConfig'
import type { Preview } from './client'

test('migration controls pick unused names', () => {
  expect(suggestName([{ tag: 'rules-direct' }, { tag: 'rules-direct-2' }])).toBe('rules-direct-3')
})
test('switching clients and local files preserves the remote draft and omits disabled fields', () => {
  const original: RuleSet = {
    type: 'remote',
    format: 'source',
    url: 'https://example.test',
    tag: 'x',
    initial_path: 'cached.json',
    download_detour: 'plain',
    update_interval: '1h',
  }
  const draft = { ...original }
  applyClient(draft, original, 'inline', '', '')
  expect(draft.download_detour).toBeUndefined()
  expect(draft.http_client).toEqual({ engine: 'go' })
  applyClient(draft, original, 'existing', 'rules', 'ignored')
  expect(draft.http_client).toBe('rules')
  const local = ruleSetPayload({ ...draft, type: 'local', path: 'a.srs' }, original)
  expect(ruleSetPayload(draft, original).initial_path).toBe('cached.json')
  expect(local).toEqual({ type: 'local', format: 'binary', path: 'a.srs', tag: 'x' })
  expect(draft.http_client).toBe('rules')
  applyClient(draft, original, 'default', '', '')
  expect(draft.http_client).toBeUndefined()
  applyClient(draft, original, 'keep', '', '')
  expect(draft).toEqual(original)
})
test('inline edits retain advanced fields without altering the original or leaking them into the diff', () => {
  const original: RuleSet = {
    tag: 'x',
    type: 'remote',
    format: 'source',
    http_client: { detour: 'proxy', version: 2, headers: { token: 'sensitive' } },
  }
  const draft = { ...original }
  applyClient(draft, original, 'inline', '', '')
  expect(draft.http_client).toEqual({ engine: 'go', version: 2, headers: { token: 'sensitive' } })
  expect(original.http_client).toMatchObject({ detour: 'proxy' })
  const preview = {
    mode: 'inline',
    client: { tag: '' },
    source: 'plain',
    edits: [{ path: 'route.rule_set[2]', tags: ['x'] }],
  } as Preview
  const diff = previewText(preview)
  expect(diff).toContain('- route.rule_set[2].download_detour = "plain"')
  expect(diff).toContain('+ route.rule_set[2].http_client = {"engine":"go"}')
  expect(diff).not.toContain('sensitive')
  expect(previewText({ ...preview, mode: 'create', client: { tag: 'a' } })).toContain(
    '+ http_clients[]',
  )
})
