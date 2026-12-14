import type { Draft, Field, Sample } from './samples'

export function visibleFields(sample: Sample, draft: Draft) {
  const visible = new Map<string, Field>()
  for (const group of sample.sections) {
    for (const field of group.fields) {
      const when = field.when
      if (!when || (visible.has(when[0]) && draft[when[0]] === when[1]))
        visible.set(field.key, field)
    }
  }
  return visible
}

export function validate(sample: Sample, draft: Draft) {
  const errors = new Map<string, string>()
  for (const field of visibleFields(sample, draft).values()) {
    const value = String(draft[field.key] ?? '').trim()
    if (!value) {
      if (field.required) errors.set(field.key, '请填写' + field.label)
      continue
    }
    switch (field.control) {
      case 'port':
        if (!/^\d+$/.test(value) || Number(value) < 1 || Number(value) > 65535)
          errors.set(field.key, '端口应为 1–65535 的整数')
        break
      case 'uuid':
        if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(value))
          errors.set(field.key, '请填写完整的 UUID')
        break
      case 'url':
        if (!URL.canParse(value) || !/^https?:\/\//i.test(value))
          errors.set(field.key, '地址需以 http:// 或 https:// 开头')
        break
      case 'duration':
        if (!/^\d+(ms|s|m|h|d|w)$/.test(value)) errors.set(field.key, '请带上时间单位，如 30s、12h')
        break
      case 'list':
        if (!items(value).length) errors.set(field.key, '请至少输入一项')
        break
    }
  }
  return errors
}

function items(text: string) {
  return text
    .split(/[,，]/)
    .map((v) => v.trim())
    .filter(Boolean)
}

// The comparison is between the two effective drafts. A disabled subfield
// can retain its value in memory without appearing in the output.
function values(sample: Sample, draft: Draft) {
  const result = new Map<string, string | boolean | number | string[]>()
  for (const field of visibleFields(sample, draft).values()) {
    const value = draft[field.key]
    if (field.control === 'toggle') {
      result.set(field.key, Boolean(value))
    } else if (
      typeof value === 'string' &&
      value.trim() &&
      !(field.choices && ['默认', '全部'].includes(value)) &&
      !(field.key === 'detour' && value === '直连')
    ) {
      if (field.control === 'list') result.set(field.key, items(value))
      else if (field.control === 'port') result.set(field.key, Number(value))
      else result.set(field.key, value)
    }
  }
  return result
}

export function differences(sample: Sample, before: Draft, after: Draft) {
  const from = values(sample, before),
    to = values(sample, after)
  return sample.sections
    .flatMap((group) => group.fields)
    .filter((f) => JSON.stringify(from.get(f.key)) !== JSON.stringify(to.get(f.key)))
    .map((field) => {
      const describe = (v: unknown) => {
        if (v === undefined) return '未设置'
        if (field.control === 'secret' || field.control === 'uuid') return '••••••'
        if (typeof v === 'boolean') return v ? '开启' : '关闭'
        return Array.isArray(v) ? v.join(', ') : String(v)
      }
      return { field, from: describe(from.get(field.key)), to: describe(to.get(field.key)) }
    })
}

export function output(sample: Sample, draft: Draft) {
  if (validate(sample, draft).size) return ''
  const result: Record<string, unknown> = {}
  if (['outbound', 'inbound', 'server', 'ruleset'].includes(sample.module)) {
    result.tag = sample.title
    if (sample.module !== 'ruleset') result.type = sample.type.toLowerCase()
  }
  for (const [path, value] of values(sample, draft)) {
    if (path === 'auth') continue
    const parts = path.split('.')
    let parent = result
    for (const [index, key] of parts.slice(0, -1).entries()) {
      parent[key] ??= parts[index + 1] === '0' ? [] : {}
      parent = parent[key] as Record<string, unknown>
    }
    const key = parts.at(-1)!
    parent[key] = key === 'password' || key === 'uuid' ? '••••••' : value
  }
  return JSON.stringify(result, null, 2)
}

export function summary(sample: Sample, draft: Draft): string[] {
  const value = (key: string) => String(draft[key] ?? '')
  const address = value('server') + ':' + value('server_port')
  switch (sample.module) {
    case 'outbound':
      return [
        value('detour'),
        address,
        draft['tls.enabled']
          ? 'TLS · ' + (value('tls.server_name') || value('server'))
          : '未启用 TLS',
      ]
    case 'inbound':
      return [
        value('listen') + ':' + value('listen_port'),
        draft.auth ? '需要身份验证' : '无需身份验证',
      ]
    case 'server':
      return [value('detour'), address + value('path')]
    case 'route':
    case 'dns':
      return [
        (draft.invert ? '排除 ' : '匹配 ') + value('domain_suffix'),
        draft.action === 'reject'
          ? draft.method === 'drop'
            ? '拒绝 · 丢弃'
            : '拒绝 · 默认'
          : value(sample.module === 'route' ? 'outbound' : 'server'),
      ]
    case 'subscription':
      return [
        value('name'),
        draft.auto_update ? '每 ' + value('update_interval') + ' 更新' : '手动更新',
        draft.probe_enabled ? '测速已启用' : '不测速',
      ]
    case 'ruleset':
      return draft.type === 'remote'
        ? [value('http_client') || '默认', value('url')]
        : ['本地文件', value('path')]
    case 'node':
      return [value('include'), value('name'), draft.type === 'urltest' ? '自动选择' : '手动选择']
  }
}
