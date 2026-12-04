import { expect, test } from 'bun:test'
import type { ApiService } from './api'
import { UserService } from './user'

test('only requests a remembered session when selected', async () => {
  const choices: boolean[] = []
  const service = new UserService(
    {
      post: async (_url: string, payload: { remember_me: boolean }) => {
        choices.push(payload.remember_me)
        return { data: { data: { token: 'test' } } }
      },
    } as unknown as ApiService,
    { setToken() {}, clearToken() {} },
  )
  await service.login('user', 'password')
  await service.login('user', 'password', true)
  expect(choices).toEqual([false, true])
})
