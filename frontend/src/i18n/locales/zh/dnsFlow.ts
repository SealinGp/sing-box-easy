// DNS 规则流程图。
export default {
  title: 'DNS 规则流程',
  desc: '规则从上到下依次匹配，部分动作命中后会继续执行下一条。',
  empty: '尚未配置 DNS 规则，所有查询将直接交给 dns.final。',
  query: '查询',
  entersRules: '进入规则列表',
  final: 'dns.final',
  servers: '服务器',
  corroborated: '日志吻合',
  predicted: '推测命中',
  runtimeOnly: '需要运行时状态：{fields}',
  loadFailed: '加载 DNS 配置失败',
  noConditions: '（无条件）',
}
