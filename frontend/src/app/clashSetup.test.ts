import { expect, test } from 'bun:test'
import {
  activationLabel,
  controllerDraft,
  ownSave,
  validController,
  withController,
} from './clashSetup'
import type { Revisions } from '../shared/config/downloads/client'

test('quick enable binds locally and preserves fields including ones unknown to this panel', () => {
  const config = { default_mode: 'global', secret: 'keep', future_option: { enabled: true } }
  const draft = { address: '0.0.0.0:7777', mode: 'direct', secret: 'new' }
  expect(withController(config, draft, false)).toEqual({
    ...config,
    external_controller: '127.0.0.1:9090',
  })
  expect(withController(config, draft, true)).toEqual({
    ...config,
    external_controller: draft.address,
    secret: 'new',
    default_mode: 'direct',
  })
  expect(controllerDraft({}).mode).toBe('rule')
})
test('action reflects whether the core runs and whether configuration is required', () => {
  expect(activationLabel(false, true, false)).toBe('enableRestart')
  expect(activationLabel(false, false, false)).toBe('enableStart')
  expect(activationLabel(true, true, false)).toBe('restart')
  expect(activationLabel(true, false, false)).toBe('start')
  expect(activationLabel(true, true, true)).toBe('saveRestart')
})
test('address validation rejects missing or invalid ports', () => {
  for (const invalid of ['', '127.0.0.1', 'localhost:0', ':65536', 'https://localhost:9090'])
    expect(validController(invalid)).toBeFalse()
  for (const valid of ['[::1]:9090', '127.0.0.1:9090', ':9090'])
    expect(validController(valid)).toBeTrue()
})
test('a concurrent change before or after the save blocks automatic activation', () => {
  const before: Revisions = { state: 'applied', saved: 'one' }
  const change = {
    at: 0,
    kind: 'save',
    revision: 'two',
    previous: 'one',
    sections: ['experimental'],
  }
  const after: Revisions = { state: 'pending', saved: 'two', change }
  expect(ownSave(before, after)).toBeTrue()
  expect(ownSave(before, { ...after, saved: 'three' })).toBeFalse()
  expect(ownSave(before, { ...after, change: { ...change, previous: 'other' } })).toBeFalse()
  expect(ownSave(before, { ...after, change: { ...change, sections: ['outbounds'] } })).toBeFalse()
})
