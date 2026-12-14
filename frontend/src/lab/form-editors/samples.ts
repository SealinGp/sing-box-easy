export const modules = {
  outbound: '出站',
  inbound: '入站',
  server: 'DNS 服务器',
  route: '路由规则',
  dns: 'DNS 规则',
  ruleset: '规则集',
  subscription: '订阅',
  node: '节点规则',
} as const

export type Module = keyof typeof modules
export type Draft = Record<string, string | boolean>
export interface Field {
  key: string
  label: string
  control?: 'port' | 'url' | 'secret' | 'toggle' | 'list' | 'duration' | 'uuid'
  choices?: string[]
  required?: boolean
  hint?: string
  when?: [string, string | boolean]
  pair?: boolean
  advanced?: boolean
}

export interface Section {
  title: string
  fields: Field[]
}

export interface Sample {
  id: string
  module: Module
  title: string
  type: string
  detail: string
  sections: Section[]
  initial: Draft
}

const server: Field = { key: 'server', label: '服务器地址', required: true, pair: true }
const port: Field = { key: 'server_port', label: '端口', required: true, control: 'port' }
const outbound: Field = {
  key: 'detour',
  label: '经由出站',
  choices: ['直连', '自动选择', '备用线路'],
  hint: '选择连接服务器时使用的上游出站。',
}
const security: Section = {
  title: 'TLS 与安全',
  fields: [
    { key: 'tls.enabled', label: '启用 TLS', control: 'toggle' },
    { key: 'tls.server_name', label: '服务器名称 · SNI', when: ['tls.enabled', true] },
    {
      key: 'tls.alpn',
      label: '应用层协议 · ALPN',
      control: 'list',
      when: ['tls.enabled', true],
      hint: '多个协议用英文逗号分隔，优先使用排在前面的协议。',
    },
    {
      key: 'tls.utls.enabled',
      label: '模拟浏览器指纹',
      control: 'toggle',
      when: ['tls.enabled', true],
    },
    {
      key: 'tls.utls.fingerprint',
      label: '客户端指纹',
      choices: ['chrome', 'firefox', 'safari', 'ios'],
      when: ['tls.utls.enabled', true],
    },
    {
      key: 'tls.insecure',
      label: '跳过证书校验',
      control: 'toggle',
      when: ['tls.enabled', true],
      advanced: true,
    },
  ],
}

const samples: Sample[] = []
const nodes = [
  ['hk1', '香港 · 中环 01', 'VLESS'],
  ['jp1', '东京 · 新宿 01', 'AnyTLS'],
  ['sg1', '新加坡 · 直连 01', 'VLESS'],
  ['tw1', '台北 · 松山 01', 'AnyTLS'],
  ['us1', '洛杉矶 · 西海岸 01', 'VLESS'],
  ['de1', '法兰克福 · 欧洲 01', 'AnyTLS'],
  ['hk2', '香港 · 九龙 02', 'VLESS'],
  ['jp2', '东京 · 备用 02', 'AnyTLS'],
] as const
for (const [id, title, type] of nodes) {
  const vless = type === 'VLESS'
  const address = id + '.example.net'
  const identity: Field[] = vless
    ? [
        { key: 'uuid', label: '用户 ID · UUID', control: 'uuid', required: true },
        { key: 'flow', label: '流控 · Flow', choices: ['默认', 'xtls-rprx-vision'] },
      ]
    : [
        { key: 'password', label: '密码', control: 'secret', required: true },
        { key: 'idle_session_timeout', label: '空闲会话超时', control: 'duration' },
      ]
  samples.push({
    id,
    module: 'outbound',
    title,
    type,
    detail: address,
    sections: [
      {
        title: '连接与认证',
        fields: [
          server,
          port,
          ...identity,
          outbound,
          { key: 'connect_timeout', label: '连接超时', control: 'duration', advanced: true },
          { key: 'tcp_fast_open', label: 'TCP 快速打开', control: 'toggle', advanced: true },
        ],
      },
      security,
    ],
    initial: {
      server: address,
      server_port: '443',
      detour: '直连',
      ...(vless
        ? { uuid: 'c7415389-c456-412e-8550-19b0265fe243', flow: 'xtls-rprx-vision' }
        : { password: 'sample-password', idle_session_timeout: '30s' }),
      'tls.enabled': true,
      'tls.server_name': address,
      'tls.alpn': 'h2, http/1.1',
      'tls.utls.enabled': true,
      'tls.utls.fingerprint': 'chrome',
    },
  })
}

for (const [index, name] of ['本机代理', '局域网代理', '测试入口'].entries()) {
  const listen = index === 1 ? '192.0.2.1' : '127.0.0.1'
  samples.push({
    id: 'in' + index,
    module: 'inbound',
    title: name,
    type: 'Mixed',
    detail: listen,
    sections: [
      {
        title: '监听地址',
        fields: [
          { key: 'listen', label: '监听地址', required: true, pair: true },
          { ...port, key: 'listen_port' },
          { key: 'tcp_keep_alive', label: 'TCP 保活间隔', control: 'duration' },
          { key: 'tcp_fast_open', label: 'TCP 快速打开', control: 'toggle' },
        ],
      },
      {
        title: '用户与认证',
        fields: [
          { key: 'auth', label: '要求身份验证', control: 'toggle' },
          { key: 'users.0.username', label: '用户名', required: true, when: ['auth', true] },
          {
            key: 'users.0.password',
            label: '密码',
            control: 'secret',
            required: true,
            when: ['auth', true],
          },
        ],
      },
    ],
    initial: {
      listen,
      listen_port: String(1080 + index),
      tcp_keep_alive: '30s',
      auth: true,
      'users.0.username': 'preview',
      'users.0.password': 'sample-login',
    },
  })
}

for (const [index, title] of ['主解析器', '备用解析器', '办公网络'].entries()) {
  const host = 'dns' + (index + 1) + '.example.org'
  samples.push({
    id: 'resolver' + index,
    module: 'server',
    title,
    type: 'HTTPS',
    detail: host,
    sections: [
      {
        title: '解析服务',
        fields: [
          server,
          port,
          { key: 'path', label: '请求路径' },
          outbound,
          { key: 'connect_timeout', label: '连接超时', control: 'duration', advanced: true },
        ],
      },
      security,
    ],
    initial: {
      server: host,
      server_port: '443',
      path: '/dns-query',
      detour: '直连',
      'tls.enabled': true,
      'tls.server_name': host,
      'tls.alpn': 'h2',
      'tls.utls.fingerprint': 'chrome',
    },
  })
}

for (const module of ['route', 'dns'] as const) {
  const dns = module === 'dns'
  for (const [index, item] of ['办公协作', '媒体服务', '开发工具', '局域网'].entries()) {
    const prefix = ['work', 'video', 'dev', 'lan'][index]!
    const target = dns ? 'server' : 'outbound'
    const choices = dns
      ? ['主解析器', '备用解析器', '办公网络']
      : ['自动选择', '香港 · 中环 01', '直连']
    samples.push({
      id: module + index,
      module,
      title: item,
      type: '规则 ' + (index + 1),
      detail: prefix + '.example.org',
      sections: [
        {
          title: '匹配条件',
          fields: [
            { key: 'domain_suffix', label: '域名后缀', control: 'list', required: true },
            {
              key: dns ? 'query_type' : 'network',
              label: dns ? '查询类型' : '网络协议',
              choices: dns ? ['全部', 'A', 'AAAA', 'HTTPS'] : ['全部', 'tcp', 'udp'],
            },
            { key: 'inbound', label: '来源入站', choices: ['全部', '本机代理', '局域网代理'] },
            { key: 'invert', label: '反选匹配结果', control: 'toggle' },
          ],
        },
        {
          title: '执行动作',
          fields: [
            { key: 'action', label: '动作', choices: ['route', 'reject'] },
            {
              key: target,
              label: dns ? '发送到 DNS 服务器' : '转发到出站',
              choices,
              when: ['action', 'route'],
              required: true,
            },
            ...(dns
              ? [
                  {
                    key: 'disable_cache',
                    label: '停用缓存',
                    control: 'toggle',
                    when: ['action', 'route'],
                  } as Field,
                ]
              : [
                  {
                    key: 'override_address',
                    label: '覆盖目标地址',
                    advanced: true,
                    when: ['action', 'route'],
                  } as Field,
                ]),
            {
              key: 'method',
              label: '拒绝方式',
              choices: ['default', 'drop'],
              when: ['action', 'reject'],
            },
          ],
        },
      ],
      initial: {
        domain_suffix: prefix + '.example.org, ' + prefix + '.example.net',
        [dns ? 'query_type' : 'network']: '全部',
        inbound: '全部',
        action: 'route',
        [target]: choices[index % 3]!,
        method: 'default',
      },
    })
  }
}

for (const [index, title] of ['国内站点', '视频服务', '开发工具'].entries()) {
  const path = ['domestic', 'streaming', 'development'][index]!
  samples.push({
    id: 'set' + index,
    module: 'ruleset',
    title,
    type: 'Rule Set',
    detail: path + '.srs',
    sections: [
      {
        title: '规则来源',
        fields: [
          { key: 'type', label: '来源', choices: ['remote', 'local'] },
          { key: 'format', label: '格式', choices: ['binary', 'source'] },
          {
            key: 'url',
            label: '下载地址',
            control: 'url',
            required: true,
            when: ['type', 'remote'],
          },
          { key: 'path', label: '本地路径', required: true, when: ['type', 'local'] },
        ],
      },
      {
        title: '下载与更新',
        fields: [
          {
            key: 'http_client',
            label: 'HTTP 客户端',
            choices: ['默认', 'rules-direct', 'rules-proxy'],
            when: ['type', 'remote'],
          },
          {
            key: 'update_interval',
            label: '更新间隔',
            control: 'duration',
            when: ['type', 'remote'],
          },
          { key: 'initial_path', label: '首次加载路径', when: ['type', 'remote'], advanced: true },
        ],
      },
    ],
    initial: {
      type: 'remote',
      format: 'binary',
      url: 'https://rules.example.org/' + path + '.srs',
      path: '/etc/sing-box/' + path + '.srs',
      http_client: 'rules-direct',
      update_interval: '24h',
    },
  })
  samples.push({
    id: 'sub' + index,
    module: 'subscription',
    title: ['常用线路', '备用线路', '差旅专用'][index]!,
    type: '订阅',
    detail: 'feed' + index + '.example.org',
    sections: [
      {
        title: '订阅来源',
        fields: [
          { key: 'name', label: '订阅名称', required: true },
          { key: 'url', label: '订阅地址', required: true, control: 'url' },
          { key: 'official_url', label: '官网', control: 'url' },
          { key: 'fetch_mode', label: '获取方式', choices: ['direct', 'proxy'] },
          { key: 'proxy_url', label: '代理地址', when: ['fetch_mode', 'proxy'], required: true },
        ],
      },
      {
        title: '更新与测速',
        fields: [
          { key: 'auto_update', label: '自动更新', control: 'toggle' },
          {
            key: 'update_interval',
            label: '更新间隔',
            control: 'duration',
            required: true,
            when: ['auto_update', true],
          },
          { key: 'probe_enabled', label: '节点测速', control: 'toggle' },
          { key: 'probe_url', label: '测速地址', control: 'url', when: ['probe_enabled', true] },
        ],
      },
    ],
    initial: {
      name: ['常用线路', '备用线路', '差旅专用'][index]!,
      url: 'https://feed' + index + '.example.org/nodes',
      official_url: 'https://example.org',
      fetch_mode: 'direct',
      auto_update: true,
      update_interval: '12h',
      probe_enabled: true,
      probe_url: 'https://example.org/check',
    },
  })
  const region = ['香港', '东京', '新加坡'][index]!
  samples.push({
    id: 'filter' + index,
    module: 'node',
    title: region + '节点',
    type: '过滤器',
    detail: '节点筛选',
    sections: [
      {
        title: '分组设置',
        fields: [
          { key: 'name', label: '名称', required: true },
          { key: 'type', label: '出站类型', choices: ['urltest', 'selector'] },
          { key: 'interval', label: '检测间隔', control: 'duration', when: ['type', 'urltest'] },
        ],
      },
      {
        title: '匹配与排除',
        fields: [
          { key: 'include', label: '包含关键词', control: 'list', required: true },
          { key: 'exclude', label: '排除关键词', control: 'list' },
        ],
      },
    ],
    initial: {
      name: region + '节点',
      type: 'urltest',
      interval: '5m',
      include: region,
      exclude: '过期, 剩余流量',
    },
  })
}

export { samples }
