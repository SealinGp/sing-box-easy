// Run from frontend/ with bun run check:architecture.
import { existsSync } from 'node:fs'
import { dirname, join, normalize } from 'node:path'
import { parse } from 'vue/compiler-sfc'
import ts from 'typescript'

const root = join(import.meta.dir, '../src')
const files = new Set<string>()
for await (const file of new Bun.Glob('**/*.{ts,vue}').scan(root)) {
  if (!/\.(test|spec|d)\.ts$/.test(file)) files.add(file)
}
const errors = new Set<string>()
const graph = new Map<string, Set<string>>()

// Existing prototype entry points. Only the router and development bootstrap may
// dynamically load a lab module. Prototype screens may consume their fixtures.
const prototypeEntries = new Set([
  'views/Lab.vue',
  'views/LabLayout.vue',
  'views/LabFunctionality.vue',
  'views/PalettePreview.vue',
  'components/PaletteStudio.vue',
])
const legacyLabEdges = new Set([
  'services/trafficPolicy.ts -> lab/dnsGroupPreview.ts',
  'composables/useManagedTraffic.ts -> lab/trafficPolicyConfig.ts',
  'components/traffic/ManagedPolicyEditor.vue -> lab/trafficPolicyConfig.ts',
  'components/traffic/PolicyRuleSetSelect.vue -> lab/trafficPolicyConfig.ts',
  'views/dashboard/ManagedTraffic.vue -> lab/DNSGroupForm.vue',
])

function checkEdge(source: string, target: string, dynamic: boolean) {
  const edge = source + ' -> ' + target
  const feature = (path: string) => /^features\/([^/]+)\//.exec(path)?.[1]
  const owner = feature(source)
  if (target.startsWith('lab/') && !source.startsWith('lab/') && !prototypeEntries.has(source)) {
    const labRoute =
      dynamic && source === 'router/index.ts' && target === 'lab/RouteFlowPreview.vue'
    const devMock = dynamic && source === 'main.ts' && target === 'lab/nodeQualityPreview.ts'
    if (!labRoute && !devMock && !legacyLabEdges.has(edge)) errors.add(edge)
  }
  if (source.startsWith('shared/') && !target.startsWith('shared/')) errors.add(edge)
  if (source.startsWith('shared/runtime/') && target.startsWith('shared/ui/')) errors.add(edge)
  if (owner && (target.startsWith('app/') || target.startsWith('demo/'))) errors.add(edge)
  if (owner && feature(target) && owner !== feature(target)) errors.add(edge)
  if (feature(target) !== owner && /^features\/[^/]+\/internal\//.test(target)) errors.add(edge)
}

function collect(source: string, script: string) {
  const ast = ts.createSourceFile(source, script, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS)
  function visit(node: ts.Node) {
    let spec: ts.Node | undefined
    const dynamic =
      ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) spec = node.moduleSpecifier
    else if (dynamic) spec = node.arguments[0]
    else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument))
      spec = node.argument.literal
    if (spec && ts.isStringLiteralLike(spec) && spec.text.startsWith('.')) {
      const base = normalize(join(dirname(source), spec.text))
      const target = [base, base + '.ts', join(base, 'index.ts')].find((file) => files.has(file))
      if (target) {
        checkEdge(source, target, dynamic)
        if (!dynamic) graph.get(source)!.add(target)
      } else if (!existsSync(join(root, base))) {
        errors.add(source + ' -> missing ' + spec.text)
      }
    }
    ts.forEachChild(node, visit)
  }
  visit(ast)
}

for (const file of files) {
  graph.set(file, new Set())
  const source = await Bun.file(join(root, file)).text()
  if (file.endsWith('.vue')) {
    const { descriptor } = parse(source, { filename: file })
    for (const block of [descriptor.script, descriptor.scriptSetup]) {
      if (block) collect(file, block.content)
    }
  } else collect(file, source)
}

// Check complete synchronous dependency paths, including paths through legacy
// modules. A cycle entirely within one feature stays that feature's concern.
const visited = new Set<string>()
const stack = new Set<string>()
function visit(file: string) {
  if (stack.has(file)) {
    const path = [...stack]
    const cycle = path.slice(path.indexOf(file))
    const layer = (name: string) => /^(features\/[^/]+|shared\/[^/]+|app)\//.exec(name)?.[1]
    if (cycle.some(layer) && new Set(cycle.map(layer)).size > 1)
      errors.add([...cycle, file].join(' -> '))
    return
  }
  if (visited.has(file)) return
  stack.add(file)
  for (const target of graph.get(file) ?? []) visit(target)
  stack.delete(file)
  visited.add(file)
}
for (const file of files) visit(file)
if (errors.size) {
  console.error([...errors].sort().join('\n'))
  process.exitCode = 1
} else console.log('Frontend architecture checks passed.')
