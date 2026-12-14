// DNS 路由检查器：查询结果与规则流程图。
export default {
  title: 'DNS 查询',
  desc: '对照实时解析结果和已保存配置推测的命中规则。',
  openDiagnostics: '诊断',
  domain: '域名',
  type: '类型',
  run: '查询',
  running: '解析中…',
  hint: '输入域名，查看它在当前配置下如何解析。',
  compareServers: '同时直接查询各已配置的服务器，以对比其结果',
  answer: '解析结果',
  noAnswer: '该查询没有返回任何记录。',
  routing: '路由',
  ruleEvaluation: '规则匹配过程',
  upstreams: '已配置的服务器',
  disagreement: '各服务器结果不一致',
  server: '服务器',
  ruleNumber: '规则 #{index}',
  noRuleMatched: '没有规则命中——查询将落到 dns.final。',
  noConditions: '（无条件）',
  inexact: '此为推测结果。有 {count} 条更靠前的规则无法在此评估，其中任意一条都可能先命中。',
  cannotEvaluate: '需要运行时状态：{fields}',
  skip: {
    detour: '仅可通过 detour {detail} 访问',
    unsupported_type: '{detail} 类型没有可对比的上游',
  },
  log: {
    no_lines:
      'sing-box 未记录此次查询的规则判定——可能没有规则命中、结果来自缓存，或 log.level 不是 debug。',
    ambiguous: '日志中有多条 DNS 事件，可能是同一次查询的多个步骤，也可能来自其他查询。',
    unverified: '无法可靠地将日志与本次查询及配置关联。',
    readError: '无法读取 sing-box 日志：{error}',
  },
  continued: '命中后继续匹配',
  ruleSetTier: {
    'sing-box': '由已安装的 sing-box 判定',
  },
  state: {
    matched: '命中',
    not_matched: '未命中',
    unevaluated: '无法判断',
  },
  toast: {
    failed: 'DNS 查询失败',
  },
  stage: {
    attribution: '正在走查规则\u2026',
    live: '正在让 sing-box 解析\u2026',
    logged: '正在从日志中读取 sing-box 的判定\u2026',
    servers: '正在比对已配置的解析器\u2026',
  },
}
