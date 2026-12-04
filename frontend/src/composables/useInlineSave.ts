import { ref } from 'vue'
import { useWorkspaceDraft } from '../shared/ui/workspaceContext'

/** Saving keeps the form mounted and errors next to the submitting control. */
export function useInlineSave(readDraft?: () => unknown, ready: () => boolean = () => true) {
  const draft = readDraft ? useWorkspaceDraft(readDraft, ready) : undefined
  const saving = ref(false)
  const saveError = ref('')
  const savedMessage = ref('')

  function clearSaveFeedback() {
    saveError.value = ''
    savedMessage.value = ''
  }

  async function persist(operation: () => Promise<unknown>, success: string, fallback: string) {
    if (saving.value) return false
    clearSaveFeedback()
    const submitted = draft?.signature.value
    saving.value = true
    try {
      await operation()
      draft?.accept(submitted)
      savedMessage.value = success
      return true
    } catch (error) {
      saveError.value = error instanceof Error && error.message.trim() ? error.message : fallback
      return false
    } finally {
      saving.value = false
    }
  }

  return { saving, saveError, savedMessage, clearSaveFeedback, persist }
}
