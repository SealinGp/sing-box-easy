// User represents a system user
export interface User {
  id: number
  username: string
  role: 'admin' | 'viewer'
  created_at: string
  updated_at: string
}

// LoginResponse carries session token and user details
export interface LoginResponse {
  token: string
  user: User
}
