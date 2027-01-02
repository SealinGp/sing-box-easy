import { inject, type InjectionKey, type Ref } from 'vue'
export interface EndpointActions {
  admin: Readonly<Ref<boolean>>
  create: (done: (tag: string) => void, suggestion?: string) => void
}
export const endpointActionsKey: InjectionKey<EndpointActions> = Symbol('endpointActions')
export const useEndpointActions = () => inject(endpointActionsKey, null)
