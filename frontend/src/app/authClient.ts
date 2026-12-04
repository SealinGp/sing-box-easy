import { apiService, type ApiService } from '../shared/runtime/http'
import type { LoginResponse } from '../features/account/model'
import type { AuthStatus } from '../shared/system/platform'
import type { BasicResponse } from '../shared/runtime/envelope'
import { session } from './session'
interface SessionWriter {
  setToken(token: string): void
  clearToken(): void
}

export class AuthClient {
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
}

export const authClient = new AuthClient(apiService, session)
