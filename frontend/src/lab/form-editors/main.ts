import { createApp } from 'vue'
import { createI18n } from 'vue-i18n'
import zh from '../../i18n/locales/zh'
import './preview.css'
import EditorComparison from './EditorComparison.vue'

// The standalone comparison has no router, account, transport or data service.
const app = createApp(EditorComparison)
app.use(createI18n({ legacy: false, locale: 'zh', messages: { zh } }))
app.mount('#app')
