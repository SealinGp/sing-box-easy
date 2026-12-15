import { shallowRef } from 'vue'

// Keep connection details out of URLs, browser history and workspace persistence.
export const pendingLogSearch = shallowRef<string>()
