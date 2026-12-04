import { apiService, type ApiService } from '../../shared/runtime/http'
import type { User } from './model'
import type { BasicResponse } from '../../shared/runtime/envelope'

export interface UserPreferences {
  overview_order: string[]
  overview_hidden?: string[]
}

export class UserService {
  private api: ApiService

  constructor(api: ApiService) {
    this.api = api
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

export const userService = new UserService(apiService)
