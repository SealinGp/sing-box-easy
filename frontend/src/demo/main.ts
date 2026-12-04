import { networkMeasurementsKey } from '../features/diagnostics/networkContext'
import { lookupNetwork, measureImage } from './browserNetwork'
import { createApp } from 'vue'
import { createRouter, createWebHashHistory } from 'vue-router'
import { installApp } from '../app/bootstrap'
import { installDemoStreams } from './streams'
import { installDemoApi } from './api'
import DemoApp from './DemoApp.vue'
import './style.css'

installDemoApi()
installDemoStreams()
const router = createRouter({
  history: createWebHashHistory(import.meta.env.BASE_URL),
  routes: [
    { path: '/', redirect: '/dashboard/overview' },
    {
      path: '/dashboard/overview',
      name: 'DashboardOverview',
      component: () => import('../app/overview/Overview.vue'),
    },
    {
      path: '/dashboard/proxies',
      name: 'DashboardProxies',
      component: () => import('../app/ProxiesRoute.vue'),
    },
    {
      path: '/dashboard/outbounds/subscriptions',
      name: 'DashboardSubscriptions',
      component: () => import('../app/SubscriptionsRoute.vue'),
    },
    { path: '/dashboard/route/rules', component: () => import('../app/RoutingRulesRoute.vue') },
    { path: '/dashboard/dns/servers', component: () => import('../features/dns/DNSServers.vue') },
    {
      path: '/dashboard/settings',
      name: 'DashboardSettings',
      component: () => import('../features/node-quality/NodeQualitySettingsCard.vue'),
    },
    ...[
      ['log', 'DashboardLog'],
      ['logs', 'DashboardLogs'],
      ['config', 'DashboardConfig'],
    ].map(([path, name]) => ({
      path: `/dashboard/${path}`,
      name,
      component: () => import('./DemoUnavailable.vue'),
    })),
    { path: '/:pathMatch(.*)*', component: () => import('./DemoUnavailable.vue') },
  ],
  scrollBehavior: () => ({ top: 0 }),
})
const app = createApp(DemoApp)
installApp(app)
app.provide(networkMeasurementsKey, { lookupNetwork, measureImage })
app.use(router)
app.mount('#app')
