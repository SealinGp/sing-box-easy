export default {
  filters: { all: '全部', blockers: '可能阻止启动', guided: '可引导迁移' },
  moreLocations: '加载更多 · 剩余 {count} 处',
  located: '已定位字段',
  changedField: '保存版本或字段已变化，请重新检查。',
  draftKept: '已保留草稿，编辑前请核对字段。',
  title: '兼容性',
  intro: '对照当前核心和目标版本，检查已保存的配置。',
  refresh: '重新检查',
  review: '查看迁移指南',
  summary: '{count} 项待处理',
  preview: '{version} · {count} 项待处理 · {blockers} 项可能阻止启动',
  untested: '暂无此目标版本的评估结果。切换前请用实际构建验证。',
  missing: '无法读取已保存的配置。请打开 JSON 编辑器检查。',
  failed: '兼容性检查失败。请重新检查后再使用之前的结果。',
  unavailable: '此服务端未提供兼容性检查。',
  installed: '已安装',
  running: '运行中',
  target: '预览目标版本',
  unknown: '未知',
  unverified: '此构建尚未经过版本评估。',
  drift: '运行中的版本与已安装版本不同。重启后配置的解析方式可能改变。',
  offline: '离线对比基于 {platform} 的测试样例。未在本机运行目标版本。',
  source: {
    executable: '已配置的可执行文件',
    adapter: '核心适配器',
    clash: 'Clash API',
    unavailable: '未获取到版本',
    fixtures: '版本测试样例',
  },
  details: '构建详情',
  binary: '程序 SHA-256',
  schema: '配置架构 SHA-256',
  tags: '构建标签',
  references: '标签引用',
  operations: '已观察的操作',
  revision: '保存版本',
  snapshot: '运行中的进程可能仍在使用较早的配置。',
  catalog: '规则库 {version}',
  issues: '配置检查结果',
  empty: '已检查的规则未发现匹配问题。',
  impact: {
    warning: '警告',
    blocker: '可能阻止启动',
    review: '需复核',
    clear: '暂无已知问题',
    unknown: '未知',
  },
  since: '{version} 起变更',
  removal: '{version} 移除',
  paths: '{count} 处配置',
  search: '按标签或 JSON 路径筛选',
  noMatch: '没有匹配的位置。',
  docs: '上游文档',
  guide: '迁移指南',
  events: '{count} 条日志',
  logs: '查看日志',
  logSummary: '近期核心日志 · {source} 共 {lines} 行',
  noLogs: '无法读取核心日志。配置检查仍可独立进行。',
  historical: '仅有日志证据',
  historyHint: '这些日志无法确认当前配置仍有问题，也无法确认迁移已成功。',
  unclassified: '未分类的迁移警告',
  producer: '日志来源版本',
  expired: '当前日志窗口内没有这条警告。',
  rule: {
    download_detour: {
      title: '远程规则集下载',
      why: '旧版 download_detour 在 1.14 中会触发警告。1.15.0-beta.1 默认启动测试失败，即使配置检查已通过。',
      action:
        '选择共享的具名 http_clients 或内联 http_client。普通直连可将 engine 设为 go，省略 detour。保留自定义路由，并在同一次编辑中移除 download_detour。',
      verify:
        '未设置 route.default_http_client 时，第一个具名客户端会成为默认值。检查其他下载任务，并分别在有、无规则集缓存时测试启动。',
    },
    client_conflict: {
      title: '下载设置冲突',
      action:
        '保留明确指定的 http_client，并同时移除 download_detour。核对预期出站，测试无缓存下载。',
    },
    empty_direct: {
      title: 'HTTP 客户端指向空直连出站',
      action:
        '普通直连可移除 detour，将 engine 设为 go。改动共享客户端前检查其他引用，并测试无缓存下载。',
    },
    implicit_client: {
      title: '隐式下载客户端',
      action:
        '明确指定具名或内联 HTTP 客户端。空对象仍会回退到默认值。添加共享客户端前，检查默认出站及其他引用。',
      verify: '测试无缓存下载和重启。1.15.0-beta.1 在隐式回退时默认启动失败。',
    },
    tun_stack: {
      title: '显式指定的 TUN 协议栈',
      action:
        '移除 stack 前检查目标构建标签及新的默认协议栈。在目标主机对比 TCP、UDP 和 DNS 路由。',
    },
    dns_address: {
      title: '旧版 DNS 地址过滤',
      action:
        '先评估目标服务器，再匹配响应并明确返回结果。用典型的 A、AAAA 查询检查规则顺序、空应答及回退。',
    },
    dns_empty: {
      title: 'DNS 规则集空匹配',
      action: '检查引用规则集的 IP 范围。在响应规则中明确空应答策略并测试回退。',
    },
    dns_strategy: {
      title: 'DNS 动作中的解析策略',
      action: '用规则条件选择地址族。移除旧策略前测试 A、AAAA 应答和内部域名解析。',
    },
    mixed_dns: {
      title: '混用 DNS 匹配模式',
      action:
        '结合所有旧版字段检查 query_type 和 ip_version。检查引用规则集，依次对比内部解析、应答和回退。',
    },
    independent_cache: {
      title: '独立 DNS 缓存',
      action:
        '检查不同解析器间的缓存隔离。确认新行为符合预期后移除 independent_cache，对比首次查询与缓存应答。',
    },
    store_rdrc: {
      title: '持久化 DNS 缓存',
      action:
        '先确定数据保留策略。用 store_dns 替代 store_rdrc 会持久化更多 DNS 数据。启用前评估隐私和磁盘占用。',
    },
    legacy_server: {
      title: '旧版 DNS 服务器格式',
      action: '将地址转换为对应类型的服务器，保留标签并检查传输方式、引导解析和相关规则。',
    },
    missing_outbound: {
      title: '路由规则引用了不存在的出站',
      action:
        '请选择已有的出站或端点。旧版本可能通过校验但无法启动，1.14.5 起校验阶段也会拒绝此配置。',
    },
    direct_action: {
      title: '直连路由动作',
      action: '改用 route 动作并指定具名直连出站。检查实际连接路径。此项仅涉及规则动作。',
    },
    numeric_delay: {
      title: '数字格式的回退延迟',
      action:
        '目标为 1.14.5 及以上时，将纳秒数转换为 300ms 等时长格式。1.14.5 和 1.14.6 不接受数字格式。',
    },
    duration_delay: {
      title: '时长格式的回退延迟',
      action: '1.14.0 至 1.14.4 需要使用纳秒数。例如 300ms 对应 300000000。请验证两种地址族。',
    },
  },
}
