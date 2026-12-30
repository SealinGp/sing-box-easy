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
const sourceRoots = new Set(['app', 'features', 'shared', 'schemas', 'i18n', 'lab', 'demo'])
for (const file of files) {
  if (file !== 'main.ts' && !sourceRoots.has(file.split('/')[0]!)) {
    errors.add('Source module needs an owner: ' + file)
  }
}
const graph = new Map<string, Set<string>>()

// Generated schemas stay at the paths used by the Go generator.
const isShared = (file: string) => file.startsWith('shared/') || file.startsWith('schemas/')
const labRoutes = new Set([
  'lab/Lab.vue',
  'lab/mobile/MobilePreview.vue',
  'lab/LabFunctionality.vue',
  'lab/LabLayout.vue',
  'lab/PalettePreview.vue',
  'lab/RouteFlowPreview.vue',
])

function checkEdge(source: string, target: string, dynamic: boolean) {
  const edge = source + ' -> ' + target
  const feature = (path: string) => /^features\/([^/]+)\//.exec(path)?.[1]
  const owner = feature(source)
  if (target.startsWith('lab/') && !source.startsWith('lab/')) {
    const labRoute = dynamic && source === 'app/router/index.ts' && labRoutes.has(target)
    const devMock = dynamic && source === 'main.ts' && target === 'lab/nodeQualityPreview.ts'
    if (!labRoute && !devMock) errors.add(edge)
  }
  if (isShared(source) && !isShared(target)) errors.add(edge)
  if (source.startsWith('shared/runtime/') && target.startsWith('shared/ui/')) errors.add(edge)
  if (source.startsWith('shared/ui/') && target.startsWith('shared/runtime/')) errors.add(edge)
  if (owner && !feature(target) && !isShared(target)) errors.add(edge)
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
      } else if (!existsSync(join(root, base)) || !/\.[a-z0-9]+$/i.test(base)) {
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

// Reject synchronous cycles crossing layers. Cycles within one feature stay local.
const layer = (file: string) => /^(features\/[^/]+|shared\/[^/]+|app)\//.exec(file)?.[1]
function pathTo(file: string, destination: string, seen: Set<string>): string[] | undefined {
  if (file === destination) return [file]
  if (seen.has(file)) return
  seen.add(file)
  for (const next of graph.get(file) ?? []) {
    const path = pathTo(next, destination, seen)
    if (path) return [file, ...path]
  }
}
for (const [file, dependencies] of graph) {
  for (const dependency of dependencies) {
    if (layer(file) === layer(dependency)) continue
    const cycle = pathTo(dependency, file, new Set())
    if (cycle) errors.add([file, ...cycle].join(' -> '))
  }
}
if (errors.size) {
  console.error([...errors].sort().join('\n'))
  process.exitCode = 1
} else console.log('Frontend architecture checks passed.')
