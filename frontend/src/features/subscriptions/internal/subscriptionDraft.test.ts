import { expect, test } from 'bun:test'
import { createDraft, subscriptionPayload, validateDraft } from './subscriptionDraft'

const translate = (key: string) => key
const stored = {
  id: 'fixture',
  name: 'Provider',
  url: 'https://example.test/feed',
  update_interval: '6h',
}

test('opening older records and creating a new subscription retain their distinct defaults', () => {
  expect(createDraft()).toMatchObject({
    auto_update: true,
    probe_enabled: true,
    update_interval: '24h',
  })
  expect(createDraft(stored)).toMatchObject({
    auto_update: false,
    probe_enabled: true,
    update_interval: '6h',
  })
  expect(createDraft({ ...stored, probe_enabled: false }).probe_enabled).toBe(false)
})

test('switching off dependent fields preserves the draft and excludes their values from the request', () => {
  const draft = createDraft({
    ...stored,
    auto_update: true,
    fetch_mode: 'proxy',
    proxy_url: ' socks5://localhost:5000 ',
    probe_url: 'http://example.test/probe',
  })
  expect(validateDraft(draft, translate)).toHaveProperty('probe_url')
  draft.probe_enabled = false
  draft.auto_update = false
  draft.fetch_mode = ''
  expect(validateDraft(draft, translate)).toEqual({})
  expect(subscriptionPayload(draft)).toMatchObject({
    probe_url: '',
    proxy_url: '',
    update_interval: '24h',
  })
  draft.probe_enabled = true
  draft.auto_update = true
  draft.fetch_mode = 'proxy'
  expect(subscriptionPayload(draft)).toMatchObject({
    probe_url: 'http://example.test/probe',
    proxy_url: 'socks5://localhost:5000',
    update_interval: '6h',
  })
})
