// 日志配置页（LogSettingsCard.vue）。
export default {
  cardTitle: 'sing-box 日志',
  coreDefault: '内核默认',
  preview: '查看配置 JSON',
  title: '日志配置',
  subtitle: '配置 sing-box 日志设置',
  loading: '正在加载日志配置...',
  disabled: {
    label: '禁用日志',
    help: '关闭所有日志输出',
  },
  level: {
    label: '日志级别',
    help: '设置要显示的最低日志级别',
  },
  output: {
    label: '输出文件',
    help: '留空使用内核默认输出，也可填写 stdout、stderr 或文件路径。',
    placeholder: '/var/log/sing-box.log',
  },
  timestamp: {
    label: '包含时间戳',
    help: '为日志条目添加时间戳',
  },
  resetDefaults: '恢复默认',
  saveConfig: '保存配置',
  toast: {
    loadFailed: '加载日志配置失败',
    savedOk: '日志配置保存成功',
    saveFailed: '保存日志配置失败',
  },
}
