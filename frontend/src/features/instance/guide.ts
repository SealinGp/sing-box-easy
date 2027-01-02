export const scenes = ['client', 'gateway', 'exit', 'relay', 'tunnel'] as const
export type Scene = (typeof scenes)[number]
interface Machine {
  role: Scene
  input: string
  output: string
}
export function example(scene: Scene): Machine[] {
  const nodes: Machine[] = [
    {
      role: scene === 'gateway' ? 'gateway' : 'client',
      input: scene === 'client' ? 'Mixed :7890' : 'TUN',
      output: 'VLESS :443',
    },
  ]
  if (scene === 'client' || scene === 'gateway') return nodes
  if (scene === 'relay' || scene === 'tunnel')
    nodes.push({ role: 'relay', input: 'VLESS :443', output: 'SS :30599' })
  nodes.push({
    role: scene === 'tunnel' ? 'tunnel' : 'exit',
    input: nodes.at(-1)!.output,
    output: scene === 'tunnel' ? 'WireGuard' : 'direct',
  })
  return nodes
}
