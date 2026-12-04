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
// Shrink these lists as the remaining controls and helpers acquire owners.
// They describe the pilot's existing dependencies, keeping new legacy imports visible in review.
const legacyDependencies: Record<string, Set<string>> = {
  proxies: new Set([
    'components/Button.vue',
    'components/FieldHelp.vue',
    'components/Input.vue',
    'components/SaveFeedback.vue',
    'components/TooltipTarget.vue',
    'composables/useFocusTarget.ts',
    'composables/useNotify.ts',
    'utils/apiErrorMessage.ts',
    'utils/focusTarget.ts',
    'volt/Dialog.vue',
    'volt/Popover.vue',
  ]),
  'node-quality': new Set([
    'components/Button.vue',
    'components/FieldHelp.vue',
    'components/Input.vue',
    'utils/apiErrorMessage.ts',
    'volt/Popover.vue',
  ]),
  subscriptions: new Set([
    'components/Button.vue',
    'components/CardActions.vue',
    'components/ChipsField.vue',
    'components/CopyIcon.vue',
    'components/FieldHelp.vue',
    'components/IconButton.vue',
    'components/Input.vue',
    'components/PopConfirm.vue',
    'components/QualityPanelShell.vue',
    'components/Reveal.vue',
    'components/SegmentedProgress.vue',
    'components/StatusIndicator.vue',
    'components/Table.vue',
    'components/TooltipTarget.vue',
    'components/TruncatedText.vue',
    'composables/useFocusTarget.ts',
    'composables/useNotify.ts',
    'plugins/dayjs.ts',
    'utils/apiErrorMessage.ts',
    'utils/focusTarget.ts',
    'utils/formatBytes.ts',
    'utils/relativeTime.ts',
    'utils/safeExternalUrl.ts',
    'volt/Dialog.vue',
    'volt/index.ts',
  ]),
  connections: new Set([
    'components/Button.vue',
    'components/StatusIndicator.vue',
    'components/Table.vue',
    'components/TooltipTarget.vue',
    'composables/useConfirm.ts',
    'composables/useFillHeight.ts',
    'composables/useNotify.ts',
    'composables/useRowHighlight.ts',
    'directives/scrollActivity.ts',
    'utils/apiErrorMessage.ts',
    'utils/flowOverlay.ts',
    'utils/focusTarget.ts',
    'utils/formatBytes.ts',
    'utils/trafficChart.ts',
    'volt/index.ts',
  ]),
  'traffic-policy': new Set([
    'components/Button.vue',
    'components/CopyIcon.vue',
    'components/Input.vue',
    'volt/MultiSelect.vue',
    'volt/Select.vue',
  ]),
}

function checkEdge(source: string, target: string, dynamic: boolean) {
  const edge = source + ' -> ' + target
  const feature = (path: string) => /^features\/([^/]+)\//.exec(path)?.[1]
  const owner = feature(source)
  if (target.startsWith('lab/') && !source.startsWith('lab/') && !prototypeEntries.has(source)) {
    const labRoute =
      dynamic && source === 'router/index.ts' && target === 'lab/RouteFlowPreview.vue'
    const devMock = dynamic && source === 'main.ts' && target === 'lab/nodeQualityPreview.ts'
    if (!labRoute && !devMock) errors.add(edge)
  }
  if (source.startsWith('shared/') && !target.startsWith('shared/')) errors.add(edge)
  if (source.startsWith('shared/runtime/') && target.startsWith('shared/ui/')) errors.add(edge)
  if (source.startsWith('shared/ui/') && target.startsWith('shared/runtime/')) errors.add(edge)
  if (
    owner &&
    !feature(target) &&
    !target.startsWith('shared/') &&
    !legacyDependencies[owner]?.has(target)
  )
    errors.add(edge)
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
