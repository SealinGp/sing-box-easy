import { inject, type InjectionKey } from 'vue'
import { lookupNetwork, measureImage } from './browserNetwork'

const browserMeasurements = { lookupNetwork, measureImage }
export const networkMeasurementsKey: InjectionKey<typeof browserMeasurements> =
  Symbol('network-measurements')

export function useNetworkMeasurements() {
  return inject(networkMeasurementsKey, browserMeasurements)
}
