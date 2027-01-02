import machine from './machine'
import ep from './ep'
import nodeShare from './nodeShare'
import editor from './editor'
import checks from './checks'
import lifecycle from './lifecycle'
import downloads from './downloads'
import compatibility from './compatibility'
import clientExport from './clientExport'
import outboundJson from './outboundJson'
import deploymentProfile from './deploymentProfile'
import orphanSubscriptions from './orphanSubscriptions'
import localRules from './localRules'
import managed from './managed'
import lab from './lab'
// English message catalog — merges all namespace modules into one object.
import common from './common'
import workspace from './workspace'
import nav from './nav'
import configProblem from './configProblem'
import proxies from './proxies'
import connections from './connections'
import overview from './overview'
import config from './config'
import settings from './settings'
import subscriptions from './subscriptions'
import subProbe from './subProbe'
import nodeRules from './nodeRules'
import inbounds from './inbounds'
import outbounds from './outbounds'
import dns from './dns'
import dnsProbe from './dnsProbe'
import dnsFlow from './dnsFlow'
import dnsTimeline from './dnsTimeline'
import route from './route'
import routeProbe from './routeProbe'
import routeFlow from './routeFlow'
import rule from './rule'
import schema from './schema'
import experimental from './experimental'
import dialer from './dialer'
import log from './log'
import logs from './logs'
import setup from './setup'
import users from './users'
import profile from './profile'
import diagnostics from './diagnostics'
import dualStack from './dualStack'
import ruleSet from './ruleSet'

export default {
  nodeShare,
  editor,
  clientExport,
  outboundJson,
  deploymentProfile,
  orphanSubscriptions,
  localRules,
  managed,
  lab,
  common,
  workspace,
  machine,
  ep,
  nav,
  configProblem,
  proxies,
  connections,
  overview,
  config,
  compatibility,
  downloads,
  lifecycle,
  checks,
  settings,
  subscriptions,
  subProbe,
  nodeRules,
  inbounds,
  outbounds,
  dns,
  dnsProbe,
  dnsFlow,
  dnsTimeline,
  route,
  routeProbe,
  routeFlow,
  rule,
  schema,
  experimental,
  dialer,
  log,
  logs,
  setup,
  users,
  profile,
  diagnostics,
  dualStack,
  ruleSet,
}
