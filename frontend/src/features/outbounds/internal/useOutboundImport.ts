import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToast } from 'primevue/usetoast'
import { nodesService } from '../nodesClient'
import { useOutboundsStore } from '../store'
import type { Outbound } from '../../../shared/config/outbound'
import {
  savePending,
  readPending,
  clearPending,
  importShare,
  isShareInput,
  newClaimId,
  previewShare,
  type ImportRow,
} from './shareImport'

export function useOutboundImport() {
  const { t, te } = useI18n()
  const toast = useToast()
  const store = useOutboundsStore()
  const showImportModal = ref(false)
  const importInput = ref('')
  const parsing = ref(false)
  const importing = ref(false)
  const error = ref('')
  const parsedNodes = ref<ImportRow[]>([])
  const selectedNodes = ref(new Set<number>())
  const share = computed(() => isShareInput(importInput.value))
  let originals: Outbound[] = []
  let claimId = ''

  function resetPreview() {
    parsedNodes.value = []
    selectedNodes.value = new Set()
    originals = []
    error.value = ''
    claimId = ''
  }

  function openImportModal() {
    importInput.value = ''
    resetPreview()
    showImportModal.value = true
  }

  function closeImportModal() {
    showImportModal.value = false
    importInput.value = ''
    resetPreview()
  }

  function message(err: unknown, fallback: string) {
    if (!(err instanceof Error)) return t(fallback)
    return te(err.message) ? t(err.message) : err.message
  }

  async function parseSubscription() {
    if (parsing.value || importing.value) return
    resetPreview()
    const input = importInput.value.trim()
    if (!input) {
      error.value = t('outbounds.toast.inputRequired')
      return
    }
    parsing.value = true
    try {
      if (share.value) {
        const pending = readPending(input)
        if (pending) {
          parsedNodes.value = pending.rows
          claimId = pending.id
        } else {
          parsedNodes.value = await previewShare(input)
          claimId = newClaimId()
        }
      } else {
        originals = (await nodesService.parseNodes(input)).data.nodes
        parsedNodes.value = originals
      }
      if (!parsedNodes.value.length) error.value = t('outbounds.toast.noNodesDetail')
      selectedNodes.value = new Set(parsedNodes.value.keys())
    } catch (err) {
      error.value = message(err, 'outbounds.toast.parseFailed')
    } finally {
      parsing.value = false
    }
  }

  function toggleNode(index: number) {
    if (importing.value) return
    if (selectedNodes.value.has(index)) selectedNodes.value.delete(index)
    else selectedNodes.value.add(index)
  }

  function toggleSelectAll() {
    selectedNodes.value =
      selectedNodes.value.size === parsedNodes.value.length
        ? new Set()
        : new Set(parsedNodes.value.keys())
  }

  async function handleImport() {
    if (importing.value || !selectedNodes.value.size) return
    error.value = ''
    importing.value = true
    try {
      const tags = parsedNodes.value
        .filter((_, index) => selectedNodes.value.has(index))
        .map((node) => node.tag)
      if (new Set(tags).size !== tags.length) {
        error.value = t('outbounds.importModal.duplicate')
        return
      }
      let counts
      if (share.value) {
        savePending(
          importInput.value.trim(),
          claimId,
          parsedNodes.value.filter((_, i) => selectedNodes.value.has(i)),
        )
        counts = await importShare(importInput.value.trim(), tags, claimId)
        clearPending(importInput.value.trim())
        await store.fetchOutbounds()
      } else {
        counts = (
          await store.addOutboundsBatch(
            originals.filter((_, index) => selectedNodes.value.has(index)),
          )
        ).data
      }
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('outbounds.toast.importedOk', {
          added: counts.added_count,
          skipped: counts.skipped_count ?? 0,
        }),
        life: 3000,
      })
      closeImportModal()
    } catch (err) {
      error.value = message(err, 'outbounds.toast.importFailed')
    } finally {
      importing.value = false
    }
  }

  return {
    showImportModal,
    importInput,
    parsing,
    parsedNodes,
    selectedNodes,
    importing,
    error,
    share,
    openImportModal,
    closeImportModal,
    parseSubscription,
    toggleNode,
    toggleSelectAll,
    handleImport,
    resetPreview,
  }
}
