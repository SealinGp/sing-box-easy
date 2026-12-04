import { createApp } from 'vue'
import './style.css'
import App from './app/App.vue'
import router from './app/router'
import { installApp } from './app/bootstrap'
import './app/plugins/monaco' // Initialize Monaco Editor workers

async function bootstrap() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).get('mock') === 'node-quality') {
    const { installNodeQualityPreview } = await import('./lab/nodeQualityPreview')
    installNodeQualityPreview()
  }
  const app = createApp(App)

  installApp(app)
  app.use(router)

  app.mount('#app')
}
void bootstrap()
