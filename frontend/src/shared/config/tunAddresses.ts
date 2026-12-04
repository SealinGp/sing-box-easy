/**
 * Default TUN address.
 *
 * NOT sing-box's own default of 172.19.0.1/30. Docker allocates bridge
 * networks from 172.17.0.0/16 upwards, so on any router also running Docker
 * — which describes most x86 OpenWrt boxes — 172.19.x collides with a live
 * bridge and traffic for that subnet disappears into the tunnel. 172.16.250/30
 * sits below Docker's range and outside the usual 192.168.x LAN space.
 */

export const RECOMMENDED_TUN_ADDRESS = '172.16.250.1/30'
export const RECOMMENDED_TUN_ADDRESS_V6 = 'fdfe:dcba:9876::1/126'
