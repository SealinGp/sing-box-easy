import axios, { type AxiosInstance, type AxiosError } from 'axios'
import { API_BASE_URL } from './apiBase'
import { ApiError, Code, type BasicResponse } from './envelope'
import { transportPolicy, type TransportPolicy } from './policy'

function isEnvelope(value: unknown): value is BasicResponse {
  return typeof value === 'object' && value !== null && 'code' in value && 'msg' in value
}

export class ApiService {
  private client: AxiosInstance

  constructor(policy: () => TransportPolicy = transportPolicy) {
    this.client = axios.create({
      baseURL: API_BASE_URL,
      timeout: 30000,
      headers: { 'Content-Type': 'application/json' },
    })
    this.client.interceptors.request.use((config) => {
      const token = policy().getToken()
      if (token) config.headers.set('Authorization', 'Bearer ' + token)
      return config
    })

    function failure(body: BasicResponse, fallback: string) {
      if (body.code === Code.Unauthorized) policy().onUnauthorized()
      const summary =
        body.code === Code.ConfigError
          ? policy().onConfigProblem(body.data, body.msg || '')
          : undefined
      const message = typeof summary === 'string' && summary ? summary : body.msg
      return new ApiError(body.code, message || fallback, body.data)
    }

    this.client.interceptors.response.use(
      (response) => {
        if (isEnvelope(response.data) && response.data.code !== Code.Success) {
          throw failure(response.data, 'Request failed')
        }
        const { method, url } = response.config
        if (url && method && ['post', 'put', 'patch', 'delete'].includes(method)) {
          policy().onMutation?.(url)
        }
        return response
      },
      (error: AxiosError) => {
        const body = error.response?.data
        if (isEnvelope(body)) throw failure(body, error.message)
        if (error.response?.status === 401) policy().onUnauthorized()
        throw error
      },
    )
  }

  get<T>(url: string): Promise<{ data: T; headers?: Record<string, unknown> }> {
    return this.client.get<T>(url)
  }

  post<T>(
    url: string,
    data?: unknown,
    config?: { headers?: Record<string, string>; timeout?: number; signal?: AbortSignal },
  ): Promise<{ data: T }> {
    return this.client.post<T>(url, data, config)
  }

  put<T>(
    url: string,
    data?: unknown,
    config?: { headers?: Record<string, string> },
  ): Promise<{ data: T }> {
    return this.client.put<T>(url, data, config)
  }

  delete<T>(
    url: string,
    data?: unknown,
    config?: { headers?: Record<string, string> },
  ): Promise<{ data: T }> {
    return this.client.delete<T>(url, { ...config, data })
  }
}

export const apiService = new ApiService()
