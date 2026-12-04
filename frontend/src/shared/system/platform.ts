// Distribution family detected by the backend.
export type SystemType = 'openwrt' | 'debian' | 'unknown'

// How this deployment is configured, fetched before any session exists.
// auth_enabled=false means every request runs as an administrator
// (e.g. "auto" mode on OpenWrt routers).
export interface AuthStatus {
  auth_enabled: boolean
  system_type: SystemType
}
// Host details for the Settings "About" card. Requires authentication.
/**
 * Free space on one filesystem the panel writes to.
 *
 * A full filesystem surfaces to the operator as an opaque driver error — SQLite
 * reports "unable to open database file (14)" when it cannot create its journal,
 * which reads like a permissions problem and is not one. Showing this next to
 * the host details makes the real cause obvious.
 */
export interface DiskUsage {
  /** The queried path, e.g. the sing-box config directory. */
  path: string
  /** Mount point of the backing filesystem, empty when it cannot be resolved. */
  mount_point: string
  /** Backing device ("/dev/sdd1", "tmpfs"), empty when unknown. */
  device: string
  total_bytes: number
  used_bytes: number
  /** Space an unprivileged writer can still consume — the number that matters. */
  free_bytes: number
  used_percent: number
}

/** Where a LAN client was seen. See app/pkg/platform/lanclients. */
export type LanClientSource = 'lease' | 'static' | 'neighbor'

/** One LAN device, from GET /system/lan-clients. `mac` is lower-case. */
export interface LanClient {
  mac: string
  ip?: string
  /** The name announced over DHCP, or the static host's name. */
  hostname?: string
  device?: string
  /** Answered recently, per the kernel neighbour table. */
  online: boolean
  sources: readonly LanClientSource[]
}

export interface LanClients {
  /** False off OpenWrt; the pickers fall back to free text. */
  supported: boolean
  clients: LanClient[]
  /** One entry per source that could not be read. */
  warnings?: string[]
}

export interface SystemInfo {
  system_type: SystemType
  service_backend: 'systemd' | 'procd' | 'process'
  os: string
  arch: string
  cpu_cores: number
  hostname: string
  kernel: string
  distribution: string
  app_version: string
  app_version_known: boolean
  sing_box_version: string
  /** One entry per distinct filesystem; empty when statfs is unavailable. */
  disks: DiskUsage[]
}
