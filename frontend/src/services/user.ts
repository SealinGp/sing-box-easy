import { ApiService } from './api'
import type { User, LoginResponse, AuthStatus, BasicResponse } from '../types/api'

export interface UserPreferences {
  overview_order: string[]
  overview_hidden?: string[]
}

interface SessionWriter {
  setToken(token: string): void
  clearToken(): void
}

export class UserService {
  private api: ApiService

  private session: SessionWriter

  constructor(api: ApiService, session: SessionWriter) {
    this.session = session
    this.api = api
  }

  // Public endpoint — reports whether this deployment requires login at all.
  async getAuthStatus(): Promise<AuthStatus> {
    const { data } = await this.api.get<BasicResponse<AuthStatus>>('/auth/status')
    return data.data
  }

  async login(username: string, password: string, rememberMe = false): Promise<LoginResponse> {
    const { data } = await this.api.post<BasicResponse<LoginResponse>>('/user/login', {
      username,
      password,
      remember_me: rememberMe,
    })
    this.session.setToken(data.data.token)
    return data.data
  }

  async logout(): Promise<void> {
    try {
      await this.api.post<BasicResponse<void>>('/user/logout')
    } finally {
      this.session.clearToken()
    }
  }

  async getMe(): Promise<User> {
    const { data } = await this.api.get<BasicResponse<User>>('/user/me')
    return data.data
  }

  async getPreferences(): Promise<UserPreferences> {
    const { data } = await this.api.get<BasicResponse<UserPreferences>>('/user/me/preferences')
    return data.data
  }

  async updatePreferences(preferences: UserPreferences): Promise<UserPreferences> {
    const { data } = await this.api.put<BasicResponse<UserPreferences>>(
      '/user/me/preferences',
      preferences,
    )
    return data.data
  }

  async listUsers(): Promise<User[]> {
    const { data } = await this.api.get<BasicResponse<User[]>>('/users')
    return data.data
  }

  async createUser(user: Partial<User> & { password?: string }): Promise<User> {
    const { data } = await this.api.post<BasicResponse<User>>('/users', user)
    return data.data
  }

  async updateUser(id: number, user: Partial<User> & { password?: string }): Promise<User> {
    const { data } = await this.api.put<BasicResponse<User>>(`/users/${id}`, user)
    return data.data
  }

  async deleteUser(id: number): Promise<void> {
    await this.api.delete<BasicResponse<void>>(`/users/${id}`)
  }
}
