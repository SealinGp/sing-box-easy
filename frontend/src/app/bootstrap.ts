import { configCatalogKey } from '../shared/config/catalog'
import { configCatalog } from './configCatalog'
import { installAppTransport } from './transport'
import type { App } from 'vue'
import { loadPrimeVue } from './plugins/primevue'
import { loadDayjs } from '../shared/dayjs'
import { loadPinia } from './plugins/pinia'
import { loadI18n } from '../i18n'

export function installApp(app: App<Element>) {
  installAppTransport()
  loadPrimeVue(app)
  loadDayjs(app)
  loadI18n(app)
  loadPinia(app)
  app.provide(configCatalogKey, configCatalog)
}
