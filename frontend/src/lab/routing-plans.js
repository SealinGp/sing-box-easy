// Standalone design study: sample data only, no service imports or persistence.
const root = document.querySelector('#preview')
const state = { plan: 'a', scenario: 'common', tracing: false, sample: 'ai' }
const plans = {
  a: { title: '顺序决策', subtitle: '看清匹配顺序与去向', reference: 'LaunchDarkly · 有序规则 + 条件分组',
    advantage: '顺着竖线读：未命中继续向下，命中从右侧离开。复杂条件在当前规则内展开。', tradeoff: '每条规则占用更多高度，适合解释和排查。', url: 'https://launchdarkly.com/docs/home/flags/target-rules' },
  b: { title: '紧凑语句', subtitle: '快速扫描大量规则', reference: 'Cloudflare · 字段 / 运算符 / 值',
    advantage: '每行直接读成一句话。优先级、完整条件摘要和出口保持对齐，展开后检查括号范围。', tradeoff: '复杂嵌套需要展开；摘要必须保留括号与连接词。', url: 'https://developers.cloudflare.com/ruleset-engine/rules-language/expressions/edit-expressions/' },
  c: { title: '分组逻辑', subtitle: '看清 AND / OR / NOT 范围', reference: 'AWS WAF / Zapier · 显式条件组',
    advantage: '把逻辑本身作为主角：满足全部、任一和取反都有清晰边界，动作放在条件组下方。', tradeoff: '单条规则最清楚，但跨规则的执行顺序不如方案 A 直观。', url: 'https://docs.aws.amazon.com/waf/latest/developerguide/waf-rule-statements-logical.html' },
}
const leaf = (field, operator, values, test) => ({ field, operator, values, test })
const all = (...children) => ({ mode: 'all', children })
const any = (...children) => ({ mode: 'any', children })
const not = child => ({ mode: 'not', children: [child] })
const tcp = () => leaf('网络', '是', ['TCP'], s => s.network === 'TCP')
const domain = () => leaf('域名', '等于或属于', ['example.com', 'example.org'], s => s.domain === 'api.example.com')
const subnet = () => leaf('目标 IP', '位于', ['198.51.100.0/24'], s => s.ip.startsWith('198.51.100.'))
const samples = {
  ai: { name: 'AI 网站', domain: 'api.example.com', network: 'TCP', ip: '203.0.113.20', port: '443' },
  ordinary: { name: '普通网站', domain: 'news.example.net', network: 'TCP', ip: '203.0.113.50', port: '443' },
  ads: { name: '广告域名', domain: 'ads.example.net', network: 'TCP', ip: '203.0.113.60', port: '443' },
  udp: { name: 'UDP 连接', domain: 'api.example.com', network: 'UDP', ip: '203.0.113.20', port: '443' },
}
function condition() {
  if (state.scenario === 'nested') return all(tcp(), any(domain(), all(subnet(), leaf('目标端口', '是', ['443', '8443'], s => ['443', '8443'].includes(s.port)))))
  if (state.scenario === 'exclude') return all(tcp(), not(any(leaf('域名', '等于或属于', ['internal.example.com'], s => s.domain === 'internal.example.com'), subnet())))
  if (state.scenario === 'many') return leaf('域名', '等于或属于任一', Array.from({ length: 18 }, (_, i) => `service-${i + 1}.example.com`), () => false)
  return all(tcp(), any(domain(), subnet()))
}
function rules() {
  return [
    { name: '识别连接协议', condition: null, action: '嗅探协议', type: 'continue' },
    { name: '拦截广告', condition: leaf('域名', '等于', ['ads.example.net'], s => s.domain === 'ads.example.net'), action: '拒绝连接', type: 'reject' },
    { name: '自定义分流', condition: condition(), action: '🤖 AI', type: 'route' },
  ]
}
function matches(node, sample) {
  if (!node) return true
  if (!node.mode) return node.test(sample)
  if (node.mode === 'not') return !matches(node.children[0], sample)
  return node.mode === 'all' ? node.children.every(n => matches(n, sample)) : node.children.some(n => matches(n, sample))
}
const esc = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6"/></svg>'
function values(node) {
  const first = node.values.slice(0, 2).map(v => `<code>${esc(v)}</code>`).join('<span class="value-or">或</span>')
  return first + (node.values.length > 2 ? `<details class="extra-values"><summary>+${node.values.length - 2}</summary><div>${node.values.slice(2).map(v => `<code>${esc(v)}</code>`).join('')}</div></details>` : '')
}
function tree(node, depth = 0) {
  if (!node) return '<span class="all-traffic">所有到达此处的流量</span>'
  const result = state.tracing ? matches(node, samples[state.sample]) : null
  const mark = result === null ? '' : `<span class="test-mark ${result ? 'yes' : 'no'}">${result ? '✓ 符合' : '× 不符合'}</span>`
  if (!node.mode) return `<div class="predicate"><span class="field">${esc(node.field)}</span><span class="operator">${esc(node.operator)}</span><span class="values">${values(node)}</span>${mark}</div>`
  const label = { all: '满足全部', any: '满足任一', not: '不满足以下条件' }[node.mode]
  return `<div class="logic-group ${node.mode}" style="--depth:${depth}"><div class="group-label"><b>${label}</b><span>${{ all: 'AND', any: 'OR', not: 'NOT' }[node.mode]}</span>${mark}</div><div class="group-children">${node.children.map((child, i) => `${i ? `<div class="connector">${node.mode === 'all' ? '且' : '或'}</div>` : ''}${tree(child, depth + 1)}`).join('')}</div></div>`
}
function expression(node) {
  if (!node) return '<span class="muted">所有流量</span>'
  if (!node.mode) return `<span>${esc(node.field)} ${esc(node.operator)} <b>${esc(node.values.slice(0, 2).join(' / '))}</b>${node.values.length > 2 ? ` <span class="muted">等 ${node.values.length} 项</span>` : ''}</span>`
  if (node.mode === 'not') return `<span class="expr-not">非</span> (${expression(node.children[0])})`
  return `(${node.children.map(expression).join(`<strong class="expr-join">${node.mode === 'all' ? '且' : '或'}</strong>`)})`
}
function action(rule) {
  if (rule.type === 'route') return `<span class="action-verb">经由</span><button class="destination" data-destination="${esc(rule.action)}">${esc(rule.action)} ${arrow}</button>`
  return `<span class="action-name ${rule.type}">${esc(rule.action)}</span>`
}
function status(rule, index, list) {
  if (!state.tracing) return ''
  if (list.slice(0, index).some(r => r.type !== 'continue' && matches(r.condition, samples[state.sample]))) return '<span class="evaluation skipped">未执行</span>'
  if (!matches(rule.condition, samples[state.sample])) return '<span class="evaluation">未命中</span>'
  return `<span class="evaluation hit">${rule.type === 'continue' ? '执行并继续' : '命中'}</span>`
}
function ladder(list) {
  return `<div class="ladder">${list.map((rule, index) => `<article class="step"><span class="step-number">${index + 1}</span><div class="step-card"><header><h3>${rule.name}</h3>${status(rule, index, list)}<span class="read-only">示例规则</span></header><div class="decision"><div class="condition-area">${tree(rule.condition)}</div><div class="match-branch"><span>${arrow} ${rule.type === 'continue' ? '执行' : '匹配时'}</span><div class="action-box">${action(rule)}</div></div></div></div></article><div class="fallthrough">${rule.type === 'continue' ? '继续处理' : '未匹配时，继续下一条'}</div>`).join('')}${fallback(list)}</div>`
}
function fallback(list) {
  const reached = state.tracing && !list.some(r => r.type !== 'continue' && matches(r.condition, samples[state.sample]))
  return `<div class="fallback"><span class="fallback-label">兜底</span><span>其余流量</span>${arrow}${action({ type: 'route', action: '🌐 默认代理' })}${reached ? '<span class="evaluation hit">使用兜底</span>' : ''}</div>`
}
function compact(list) {
  return `<div class="compact"><div class="table-heading"><span>优先级</span><span>匹配条件</span><span>执行动作</span></div>${list.map((rule, index) => `<details class="compact-rule"><summary><span class="compact-number">${index + 1}</span><span class="compact-expression">${expression(rule.condition)}</span><span class="compact-outcome">${action(rule)}${status(rule, index, list)}</span><span class="expand-hint">展开⌄</span></summary><div class="compact-detail">${tree(rule.condition)}<p class="detail-foot">${rule.type === 'continue' ? '执行后继续处理下一条规则' : '匹配时执行此动作；未匹配继续下一条规则'}</p></div></details>`).join('')}${fallback(list)}</div>`
}
function grouped(list) {
  return `<div class="grouped">${list.map((rule, index) => `<article class="group-card"><header><span class="group-order">${index + 1}</span><h3>${rule.name}</h3>${status(rule, index, list)}</header><div class="group-body"><div class="section-caption">当以下条件成立</div>${tree(rule.condition)}</div><footer><span>则</span>${action(rule)}${rule.type === 'continue' ? '<span class="continue-label">→ 继续下一条</span>' : ''}</footer></article>`).join('')}${fallback(list)}</div>`
}
function traceSummary(list) {
  if (!state.tracing) return ''
  const sample = samples[state.sample]
  const matched = list.find(r => r.type !== 'continue' && matches(r.condition, sample))
  return `<div class="trace-summary"><span class="trace-dot"></span><code>${sample.domain}</code><span>${sample.network} · ${sample.ip}:${sample.port}</span>${arrow}<b>${matched ? `${matched.name} · ${matched.type === 'route' ? '经由 ' : ''}${matched.action}` : '兜底 · 🌐 默认代理'}</b></div>`
}
function render() {
  const list = rules()
  const plan = plans[state.plan]
  root.innerHTML = `<aside class="sidebar"><a class="brand" href="/dashboard/route/rules"><span class="brand-icon">S</span>sing-box-easy</a><span class="sidebar-label">配置</span><span class="nav-item">代理节点</span><span class="nav-item active">路由规则</span><span class="nav-item">DNS</span><div class="sidebar-bottom">交互设计研究<br><span>不读取或修改配置</span></div></aside>
  <main><div class="breadcrumb">路由 <span>/</span> 规则 <span>/</span> 设计预览</div><header class="page-heading"><div><h1>路由规则 <span class="preview-badge">PREVIEW</span></h1><p>同一组规则，三种阅读方式。切换方案与条件场景进行比较。</p></div><a class="back-link" href="/dashboard/route/rules">返回当前页面 ${arrow}</a></header>
  <nav class="plan-tabs" aria-label="布局方案">${Object.entries(plans).map(([key, p]) => `<button data-plan="${key}" aria-pressed="${state.plan === key}" class="plan-tab ${state.plan === key ? 'selected' : ''}"><span class="plan-letter">${key.toUpperCase()}</span><span><strong>${p.title}${key === 'a' ? '<small>推荐探索</small>' : ''}</strong><span>${p.subtitle}</span></span></button>`).join('')}</nav>
  <div class="plan-note"><div><strong>${plan.title}</strong><p>${plan.advantage}</p></div><div class="tradeoff"><span>取舍</span>${plan.tradeoff}</div></div>
  <section class="preview-workspace"><div class="toolbar"><label>条件场景 <select id="scenario"><option value="common">常见条件 · AND + OR</option><option value="nested">嵌套条件 · A 且 (B 或 C)</option><option value="exclude">排除条件 · NOT 整个组</option><option value="many">大量值 · 18 个域名</option></select></label><div class="trace-controls"><label class="switch-label"><input id="tracing" type="checkbox" ${state.tracing ? 'checked' : ''}>模拟一条连接</label>${state.tracing ? `<select id="sample" aria-label="示例连接">${Object.entries(samples).map(([key, s]) => `<option value="${key}">${s.name}</option>`).join('')}</select>` : ''}</div><span class="sample-badge">示例数据</span></div>
  ${traceSummary(list)}<div class="rules-body">${state.plan === 'a' ? ladder(list) : state.plan === 'b' ? compact(list) : grouped(list)}</div></section>
  <footer class="research-footer"><span>设计参考</span><a href="${plan.url}" target="_blank" rel="noopener">${plan.reference} ↗</a><span>模拟结果仅演示交互，不代表 sing-box 实际探测</span></footer></main>
  <dialog id="destination-dialog"><div class="dialog-header"><span>出站目的地</span><button id="close-destination" aria-label="关闭">×</button></div><h2 id="destination-name"></h2><p>点击出口名称后，正式页面将定位到对应代理分组或节点。</p><div class="mock-node"><span>🇭🇰 香港 01</span><span class="node-latency">128 ms</span></div><div class="mock-node"><span>🇸🇬 新加坡 02</span><span class="node-latency">186 ms</span></div><a id="open-proxy" class="primary-link" target="_blank" rel="noopener">在代理页查看 ${arrow}</a><small>以上节点为预览示例</small></dialog>`
  document.querySelector('#scenario').value = state.scenario
  if (state.tracing) document.querySelector('#sample').value = state.sample
  root.querySelectorAll('[data-plan]').forEach(button => button.addEventListener('click', () => { state.plan = button.dataset.plan; render(); document.querySelector(`[data-plan="${state.plan}"]`).focus() }))
  document.querySelector('#scenario').addEventListener('change', event => { state.scenario = event.target.value; render(); document.querySelector('#scenario').focus() })
  document.querySelector('#tracing').addEventListener('change', event => { state.tracing = event.target.checked; render(); document.querySelector('#tracing').focus() })
  document.querySelector('#sample')?.addEventListener('change', event => { state.sample = event.target.value; render(); document.querySelector('#sample').focus() })
  root.querySelectorAll('[data-destination]').forEach(button => button.addEventListener('click', event => {
    event.preventDefault()
    const name = button.dataset.destination
    document.querySelector('#destination-name').textContent = name
    document.querySelector('#open-proxy').href = `/dashboard/proxies?focus=${encodeURIComponent(name)}`
    document.querySelector('#destination-dialog').showModal()
  }))
  document.querySelector('#close-destination').addEventListener('click', () => document.querySelector('#destination-dialog').close())
  document.querySelector('#destination-dialog').addEventListener('click', event => { if (event.target === event.currentTarget) event.currentTarget.close() })
}
render()
