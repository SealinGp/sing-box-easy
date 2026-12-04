import { expect, spyOn, test } from 'bun:test'
import { createPinia, setActivePinia } from 'pinia'
import { configCatalog } from './configCatalog'
import { dnsService } from '../features/dns/client'
import { useDNSStore } from '../features/dns/store'
import { routeService } from '../features/routing/client'

test('schema pickers share editor state and concurrent rule-set loads', async () => {
  setActivePinia(createPinia())
  const readDns = spyOn(dnsService, 'getDNSServers').mockResolvedValue({
    code: 0,
    msg: '',
    data: { servers: [{ tag: 'lan', type: 'local' }] },
  })
  const readSets = spyOn(routeService, 'getRuleSets').mockResolvedValue({
    code: 0,
    msg: '',
    data: { rule_sets: [{ tag: 'local-rules', type: 'local', format: 'source' }] },
  })
  try {
    const first = configCatalog()
    const second = configCatalog()
    await first.fetchDNSServers()
    expect(second.dnsServers.value).toEqual(useDNSStore().dnsServers)
    useDNSStore().dnsServers = []
    expect(first.dnsServers.value).toHaveLength(0)
    await Promise.all([first.ensureRuleSets(), second.ensureRuleSets()])
    expect(readSets).toHaveBeenCalledTimes(1)
    expect(second.ruleSets.value[0]?.tag).toBe('local-rules')
  } finally {
    readDns.mockRestore()
    readSets.mockRestore()
  }
})
