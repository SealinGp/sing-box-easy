export interface InstallTask {
  id?: string
  task_id?: string
  status: 'running' | 'completed' | 'failed'
  message: string
  error?: string
}
export interface DashboardTask {
  id: string
  status: 'running' | 'completed' | 'failed'
  message: string
  error?: string
}
