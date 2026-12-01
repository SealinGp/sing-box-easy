import './connections-preview.css'
import './connections-tiles-preview.css'
import './connections-list-preview.css'

// Isolated design prototype: synthetic documentation-range addresses only. No API calls.
const devices = [
  { name: 'Leo 的 MacBook', ip: '192.168.31.162', kind: 'computer' },
  { name: '客厅 Apple TV', ip: '192.168.31.112', kind: 'tv' },
  { name: '工作室 NAS', ip: '192.168.31.240', kind: 'server' },
  { name: 'Leo 的 iPhone', ip: '192.168.31.107', kind: 'phone' },
]
const destinations = [
  ['chat.example.com', '203.0.113.24', 'AI 服务', 'Claude', '美国 · US 01', 'TCP', 184, 12],
  ['video.example.com', '198.51.100.18', '在线视频', '流媒体', '香港 · HK 02', 'UDP', 2840, 38],
  ['files.example.com', '203.0.113.52', '文件同步', '直连', '直连', 'TCP', 36, 720],
  ['api.example.com', '198.51.100.27', '应用接口', '自动选择', '日本 · JP 03', 'TCP', 8.2, 2.4],
  ['192.168.9.2', '192.168.9.2', '内网服务', 'WireGuard', 'tparts-endpoint', 'TCP', 24, 1.7],
  ['dns.example.net', '192.0.2.53', '域名解析', '直连', '直连', 'UDP', 0.8, 0.3],
]
const state = { mode: 'groups', layout: 'list', density: 'comfortable', query: '', device: '', filter: 'all', selected: null, paused: false, busy: false, dark: false, page: 0, expanded: new Set(devices.map(d => d.ip)), closed: new Set(), overrides: {}, tick: 0 }
const iconPaths = {
  computer: '<rect x="3" y="4" width="18" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
  tv: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m8 2 4 3 4-3M8 22h8"/>',
  server: '<rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6h.01M7 17h.01M11 6h6M11 17h6"/>',
  phone: '<rect x="6" y="2" width="12" height="20" rx="3"/><path d="M10 18h4"/>',
  search: '<circle cx="10" cy="10" r="6"/><path d="m15 15 6 6"/>',
  arrow: '<path d="M4 12h16m-6-6 6 6-6 6"/>',
  down: '<path d="M12 3v18m-6-6 6 6 6-6"/>',
  up: '<path d="M12 21V3m-6 6 6-6 6 6"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  chevron: '<path d="m8 5 7 7-7 7"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z"/>',
}
const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${iconPaths[name] || iconPaths.globe}</svg>`
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c]))
const rows = () => Array.from({ length: state.busy ? 200 : 12 }, (_, i) => {
  const d = devices[i % devices.length], dest = destinations[i % destinations.length]
  return { id:i, device:d, host:dest[0], ip:dest[1], service:dest[2], group:dest[3], node:state.overrides[dest[3]] || dest[4], network:dest[5], down:dest[6] * (i < 6 ? 1 : .21), up:dest[7] * (i < 6 ? 1 : .21), port:dest[5] === 'UDP' && i % 6 === 5 ? 53 : 443, sourcePort:52104 + i * 17, idle:i % 7 === 6, closed:state.closed.has(i) }
})
const filtered = () => rows().filter(r => (!state.device || r.device.ip === state.device) && (state.filter === 'closed' ? r.closed : !r.closed && (state.filter !== 'traffic' || !r.idle)) && `${r.device.name} ${r.device.ip} ${r.host} ${r.ip} ${r.group} ${r.node}`.toLowerCase().includes(state.query.toLowerCase().trim()))
const speed = (r, kind) => {
  if (r.closed || r.idle) return '0 KB/s'
  const n = r[kind] * (1 + Math.sin(state.tick * .6 + r.id) * .07)
  return n >= 1024 ? `${(n / 1024).toFixed(2)} MB/s` : `${n < 10 ? n.toFixed(1) : Math.round(n)} KB/s`
}
const modes = { groups: ['按设备分组', '先找到设备，再查看它的连接。'], compact: ['紧凑连接', '所有连接一起显示，标明来源设备。'] }

function shell() {
  document.querySelector('#app').innerHTML = `
    <header class="preview-bar"><div><span class="eyebrow">DESIGN PREVIEW</span><strong>连接页 · 列表与卡片</strong><span class="preview-note">模拟数据 · 不会修改配置</span></div><div class="preview-controls"><label><input id="busy" type="checkbox" ${state.busy?'checked':''}>200 条连接</label><button id="theme">${state.dark?'浅色':'深色'}</button></div></header>
    <div class="preview-choices" role="tablist" aria-label="设计方向">${Object.entries(modes).map(([key,[label,description]],i)=>`<button role="tab" aria-selected="${state.mode===key}" data-mode="${key}"><span class="choice-number">0${i+2}</span><span><strong>${label}</strong><small>${description}</small></span></button>`).join('')}</div>
    <div class="workspace"><aside><div class="brand"><span>↗</span> Sing Box Easy</div><small>运行监控</small><a href="#" data-inert>${icon('globe')}概览</a><a href="#" data-inert>${icon('server')}节点</a><a href="#" aria-current="page">${icon('arrow')}连接</a><a href="#" data-inert>${icon('server')}日志</a><small>连接与节点</small><a href="#" data-inert>${icon('down')}入站</a><a href="#" data-inert>${icon('up')}出站</a><a href="#" data-inert>${icon('globe')}订阅</a><small>网络</small><a href="#" data-inert>${icon('globe')}DNS</a><a href="#" data-inert>${icon('arrow')}路由</a><div class="aside-bottom"><i></i>sing-box <span>运行中</span></div></aside>
    <section class="content"><div class="work-tabs"><span>节点</span><span class="active">连接 ×</span><span>DNS 规则</span><span class="tab-hint">工作页签示意</span></div><main>
      <div class="heading"><div><span class="eyebrow">LIVE CONNECTIONS</span><h1>连接，一眼看清</h1><p>更短的连线，更集中的信息。点击连接，在原处展开详情。</p></div><div class="totals"><span><small>下载</small><strong id="total-down">—</strong></span><span><small>上传</small><strong id="total-up">—</strong></span><button id="pause" aria-pressed="${state.paused}">${state.paused?'继续模拟':'暂停模拟'}</button></div></div>
      <div class="toolbar"><label class="search">${icon('search')}<input id="search" value="${esc(state.query)}" placeholder="搜索设备、域名、IP 或出口…" aria-label="搜索连接"></label><select id="device" aria-label="来源设备"><option value="">全部设备</option>${devices.map(d=>`<option value="${d.ip}" ${state.device===d.ip?'selected':''}>${d.name}</option>`).join('')}</select><div class="filters">${[['all','活跃'],['traffic','有流量'],['closed','已关闭']].map(([k,v])=>`<button data-filter="${k}" aria-pressed="${state.filter===k}">${v}</button>`).join('')}</div></div>
      <div class="list-meta"><span id="count"></span><span>线箭头表示连接发起方向 · ↓ 接收 / ↑ 发送</span></div><div class="density"><span>显示方式</span><button data-layout="list" aria-pressed="${state.layout==='list'}">密集列表</button><button data-layout="cards" aria-pressed="${state.layout==='cards'}">卡片</button>${state.layout==='cards'?`<span class="density-separator">卡片密度</span><button data-density="comfortable" aria-pressed="${state.density==='comfortable'}">宽松</button><button data-density="dense" aria-pressed="${state.density==='dense'}">紧凑</button>`:''}</div><div id="connections"></div><div id="pagination"></div>
      <footer>设计预览：点击任意连接线查看详情，也可试试搜索、分组、暂停和切换出口。</footer>
    </main></section></div><dialog id="switcher"><div class="dialog-head"><div><span class="eyebrow">模拟操作</span><h2>切换代理组</h2></div><button data-close-dialog aria-label="关闭">${icon('close')}</button></div><p>切换作用于整个代理组，已建立的连接不会自动换线。</p><div id="node-options"></div></dialog>`
  bindShell(); render()
}
function lane(r, grouped = false) {
  if (state.layout === 'list') return listLine(r, grouped)
  const selected = state.selected === r.id
  return `<article class="connection ${selected?'selected':''} ${r.closed?'closed':''}" data-id="${r.id}">
    ${r.closed?'':`<button class="card-close" data-disconnect="${r.id}" aria-label="关闭到 ${esc(r.host)} 的连接（模拟）" title="关闭连接（模拟）">${icon('close')}</button>`}
    ${grouped?'':`<div class="card-device">${icon(r.device.kind)}<span>${esc(r.device.name)}</span><button class="rename" data-rename="${r.device.ip}" aria-label="备注 ${esc(r.device.name)}" title="备注设备">✎</button><small>${r.device.ip}</small></div>`}
    <button class="tile-line" data-detail="${r.id}" aria-expanded="${selected}" aria-controls="detail-${r.id}">
      <span class="tile-source"><small>源端口</small><strong>:${r.sourcePort}</strong></span>
      <span class="tile-wire"><small>${r.network}</small><i></i></span>
      <span class="tile-target"><strong title="${esc(r.host)}">${esc(r.host)}</strong><small>${r.ip}:${r.port}</small></span>
      <span class="tile-footer"><span class="tile-route" title="${esc(r.group+' · '+r.node)}">${esc(r.group)}${r.node!==r.group?' · '+esc(r.node):''}</span>
      <span class="tile-rates"><b data-speed="${r.id}-down">${speed(r,'down')}</b><small>↓</small><span data-speed="${r.id}-up">${speed(r,'up')}</span><small>↑</small></span></span>
    </button>
  </article>`
}
function listLine(r, grouped) {
  return `<article class="connection list-connection ${state.selected===r.id?'selected':''}" data-id="${r.id}">
    <button class="list-line" data-detail="${r.id}" aria-expanded="${state.selected===r.id}" aria-controls="detail-${r.id}">
      <span class="list-source" title="${esc(r.device.name)} · ${r.device.ip}:${r.sourcePort}">${grouped?'':esc(r.device.name)+' '}<small>:${r.sourcePort}</small></span>
      <span class="list-arrow" aria-hidden="true">→</span>
      <strong class="list-host" title="${esc(r.host)}:${r.port}">${esc(r.host)}<small>:${r.port}</small></strong>
      <span class="list-protocol">${r.network}</span>
      <span class="list-exit" title="${esc(r.group+' · '+r.node)}">${esc(r.group)}${r.node!==r.group?' · '+esc(r.node):''}</span>
      <span class="list-rate">↓ <b data-speed="${r.id}-down">${speed(r,'down')}</b></span>
      <span class="list-rate upload">↑ <b data-speed="${r.id}-up">${speed(r,'up')}</b></span>
      <span class="list-chevron" aria-hidden="true">${icon('chevron')}</span>
    </button>
  </article>`
}
function positionDetail() {
  document.querySelectorAll('.tile-grid').forEach(grid => {
    const panel = grid.querySelector(':scope > .detail')
    if (!panel) return
    const cards = [...grid.querySelectorAll(':scope > .connection')]
    const index = cards.findIndex(card => Number(card.dataset.id) === state.selected)
    const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length
    panel.style.gridRow = String(Math.floor(index / columns) + 2)
  })
}
function fillDetails() {
  document.querySelectorAll('.tile-grid').forEach(grid => {
    if (!grid.querySelector('.selected')) return
    const row = rows().find(r => r.id === state.selected)
    if (row) grid.insertAdjacentHTML('beforeend', detail(row))
  })
  positionDetail()
}
const resize = new ResizeObserver(positionDetail)
resize.observe(document.documentElement)

function detail(r) {
  return `<section class="detail" id="detail-${r.id}"><div class="detail-header"><strong>这条连接经过哪里</strong><button class="quiet" data-detail="${r.id}">收起 ${icon('close')}</button></div><div class="route-path"><span>${icon(r.device.kind)} ${esc(r.device.name)}</span>${icon('arrow')}<button class="group-link" data-switch="${esc(r.group)}" ${['直连','WireGuard'].includes(r.group)?'disabled':''}>${esc(r.group)}${!['直连','WireGuard'].includes(r.group)?' ↗':''}</button>${icon('arrow')}<span>${esc(r.node)}</span>${icon('arrow')}<span>${esc(r.host)}</span></div><dl><div><dt>来源地址</dt><dd>${r.device.ip}:${r.sourcePort}</dd></div><div><dt>目标地址</dt><dd>${r.ip}:${r.port}</dd></div><div><dt>命中规则</dt><dd>${r.group==='直连'?'内网与直连规则':'规则集 · '+esc(r.service)}</dd></div><div><dt>入站 / 类型</dt><dd>tun-in · ${r.network}</dd></div><div><dt>连接时长</dt><dd>${2+r.id} 分 18 秒</dd></div><div><dt>累计接收 / 发送</dt><dd>18.4 MB / 2.1 MB</dd></div></dl><div class="detail-footer"><span>${r.closed?'已关闭的连接保留供排查。':'切换出口不会强制中断这条已建立的连接。'}</span>${r.closed?'':`<button class="danger" data-disconnect="${r.id}">关闭这条连接（模拟）</button>`}</div></section>`
}
function render() {
  const result = filtered(), pageSize = 40
  state.page = Math.min(state.page, Math.max(0, Math.ceil(result.length/pageSize)-1))
  const visible = result.slice(state.page*pageSize,(state.page+1)*pageSize)
  const root = document.querySelector('#connections')
  document.documentElement.dataset.layout = state.layout
  root.className = state.mode + (state.mode === 'compact' ? ' tile-grid' : '')
  document.querySelector('#count').textContent = `${result.length} 条${state.filter==='closed'?'已关闭':'活跃'}连接${state.paused?' · 模拟已暂停':''}`
  if (!result.length) root.innerHTML = '<div class="empty">没有匹配的连接<small>试试其他域名，或切换设备筛选。</small></div>'
  else if (state.mode === 'groups') root.innerHTML = devices.map(d=>{
    const connections = visible.filter(r=>r.device.ip===d.ip)
    if (!connections.length) return ''
    return `<section class="device-group"><div class="device-heading-wrap"><button class="device-heading" data-device-toggle="${d.ip}" aria-expanded="${state.expanded.has(d.ip)}">${icon(d.kind)}<span><strong>${esc(d.name)}</strong><small>${d.ip}</small></span><span class="group-count">${connections.length}${result.length > visible.length ? " / " + result.filter(r=>r.device.ip===d.ip).length : ""} 条连接</span>${icon('chevron')}</button><button class="rename" data-rename="${d.ip}" aria-label="备注 ${esc(d.name)}" title="备注设备">✎</button></div>${state.expanded.has(d.ip)?`<div class="group-connections tile-grid">${connections.map(r=>lane(r,true)).join('')}</div>`:''}</section>`
  }).join('')
  else root.innerHTML = visible.map(r=>lane(r)).join('')
  document.querySelector('#pagination').innerHTML = result.length>pageSize ? `<span>第 ${state.page+1} / ${Math.ceil(result.length/pageSize)} 页 · ${result.length} 条结果</span><div><button data-page="-1" ${state.page===0?'disabled':''}>上一页</button><button data-page="1" ${(state.page+1)*pageSize>=result.length?'disabled':''}>下一页</button></div>` : ''
  fillDetails()
  updateSpeeds()
}
function updateSpeeds() {
  const all = rows(), active=all.filter(r=>!r.closed)
  document.querySelector('#total-down').textContent = (active.reduce((s,r)=>s+(r.idle?0:r.down),0)/1024).toFixed(2)+' MB/s'
  document.querySelector('#total-up').textContent = (active.reduce((s,r)=>s+(r.idle?0:r.up),0)/1024).toFixed(2)+' MB/s'
  document.querySelectorAll('[data-speed]').forEach(el=>{const [id,kind]=el.dataset.speed.split('-');el.textContent=speed(all[Number(id)],kind)})
}
function bindShell() {
  document.querySelector('#search').addEventListener('input', e=>{state.query=e.target.value;state.page=0;render()})
  document.querySelector('#device').addEventListener('change', e=>{state.device=e.target.value;state.page=0;render()})
  document.querySelector('#busy').addEventListener('change', e=>{state.busy=e.target.checked;state.page=0;render()})
  document.querySelector('#pause').onclick=()=>{state.paused=!state.paused;document.querySelector('#pause').textContent=state.paused?'继续模拟':'暂停模拟';document.querySelector('#pause').setAttribute('aria-pressed',String(state.paused));render()}
  document.querySelector('#theme').onclick=()=>{state.dark=!state.dark;document.documentElement.dataset.theme=state.dark?'dark':'light';document.querySelector('#theme').textContent=state.dark?'浅色':'深色'}
}
document.addEventListener('click', e=>{
  const b=e.target.closest('button,a');if(!b)return
  if(b.matches('aside a')){e.preventDefault();return}
  if(b.dataset.layout){state.layout=b.dataset.layout;shell();document.querySelector(`[data-layout="${state.layout}"]`)?.focus({preventScroll:true})}
  if(b.dataset.density){state.density=b.dataset.density;document.documentElement.dataset.density=b.dataset.density;document.querySelectorAll('[data-density]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));positionDetail()}
  if(b.dataset.rename){
    const device=devices.find(d=>d.ip===b.dataset.rename)
    const dialog=document.createElement('dialog');dialog.className='rename-dialog'
    dialog.innerHTML=`<form><h2>备注设备</h2><p>${device.ip} · 仅本次预览有效</p><label>设备名称<input maxlength="40" name="name" value="${esc(device.name)}" required></label><div><button type="button" data-cancel>取消</button><button type="submit">保存名称</button></div></form>`
    document.body.append(dialog);dialog.showModal();dialog.querySelector('input').select()
    dialog.querySelector('[data-cancel]').onclick=()=>dialog.close()
    dialog.onclose=()=>{dialog.remove();document.querySelector(`[data-rename="${device.ip}"]`)?.focus()}
    dialog.querySelector('form').onsubmit=e=>{e.preventDefault();const name=dialog.querySelector('input').value.trim();if(!name)return;device.name=name;render();document.querySelector(`#device option[value="${device.ip}"]`).textContent=name;dialog.close()}
  }
  if(b.dataset.mode){state.mode=b.dataset.mode;state.page=0;shell()}
  if(b.dataset.filter){state.filter=b.dataset.filter;state.page=0;shell()}
  if(b.dataset.detail!==undefined){const id=Number(b.dataset.detail);state.selected=state.selected===id?null:id;render();document.querySelector(`[data-detail="${id}"]`)?.focus({preventScroll:true})}
  if(b.dataset.deviceToggle){const ip=b.dataset.deviceToggle;state.expanded.has(ip)?state.expanded.delete(ip):state.expanded.add(ip);render()}
  if(b.dataset.page){state.page+=Number(b.dataset.page);render();document.querySelector('#connections').scrollIntoView({block:'start'})}
  if(b.dataset.disconnect!==undefined){
    const id=Number(b.dataset.disconnect);state.closed.add(id);if(state.selected===id)state.selected=null;render()
    document.querySelector('.list-line,.tile-line')?.focus({preventScroll:true})
  }
  if(b.dataset.switch){const group=b.dataset.switch;const current=state.overrides[group]||rows().find(r=>r.group===group)?.node;document.querySelector('#node-options').innerHTML=['美国 · US 01','香港 · HK 02','日本 · JP 03'].map((node,i)=>`<button data-node="${node}" data-group="${group}" aria-pressed="${node===current}"><span>${node}<small>${node===current?'当前选择':'可用'}</small></span><b>${[146,38,72][i]} ms</b></button>`).join('');document.querySelector('#switcher').showModal()}
  if(b.dataset.node){state.overrides[b.dataset.group]=b.dataset.node;document.querySelector('#switcher').close();render()}
  if(b.hasAttribute('data-close-dialog'))document.querySelector('#switcher').close()
})
shell()
setInterval(()=>{if(!state.paused&&!document.hidden){state.tick++;updateSpeeds()}},1400)
