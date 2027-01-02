import type { InjectionKey, ShallowRef } from 'vue'
import type { Sample } from '../../features/instance/paths'
export const livePaths: InjectionKey<ShallowRef<Sample[]>> = Symbol('overviewLivePaths')
