import { createApp } from 'vue'
import { installApp } from '../app/bootstrap'
import '../style.css'
import '../app/plugins/monaco'
import LocalRuleSetPreview from './LocalRuleSetPreview.vue'

const app = createApp(LocalRuleSetPreview)
installApp(app)
app.mount('#app')
