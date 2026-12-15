import { useEditorSaved } from '../../../shared/ui/editor/editorContext'
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotify } from '../../../shared/ui/useNotify'
import type { Subscription } from '../model'
import { subscriptionService } from '../client'
import { createDraft, subscriptionPayload, validateDraft } from './subscriptionDraft'

export function useSubscriptionEditor(onSaved: () => Promise<void>) {
  const { t } = useI18n()
  const savedEditor = useEditorSaved()
  const notify = useNotify()
  const formData = ref(createDraft())
  const isSaving = ref(false)
  const saveError = ref('')
  const showModal = ref(false)
  const editingSubscription = ref<Subscription | null>(null)

  const fetchModeOptions = computed(() => [
    { value: '', label: t('subscriptions.form.fetchModeDirect') },
    { value: 'clean_dns', label: t('subscriptions.form.fetchModeCleanDns') },
    { value: 'proxy', label: t('subscriptions.form.fetchModeProxy') },
  ])

  const formErrors = ref<Record<string, string>>({})

  const isEditing = computed(() => !!editingSubscription.value)
  const modalTitle = computed(() =>
    isEditing.value ? t('subscriptions.modal.edit') : t('subscriptions.modal.add'),
  )
  const isFormValid = computed(() => {
    return formData.value.name.trim() !== '' && formData.value.url.trim() !== ''
  })

  function open(subscription?: Subscription) {
    if (isSaving.value) return
    editingSubscription.value = subscription ?? null
    formData.value = createDraft(subscription)
    formErrors.value = {}
    saveError.value = ''
    showModal.value = true
  }

  function setVisible(value: boolean) {
    if (!isSaving.value) showModal.value = value
  }

  const saveSubscription = async () => {
    if (isSaving.value) return
    saveError.value = ''
    formErrors.value = validateDraft(formData.value, t)
    if (Object.keys(formErrors.value).length) {
      return
    }

    isSaving.value = true
    try {
      const subscriptionData = subscriptionPayload(formData.value)
      let response
      if (isEditing.value && editingSubscription.value) {
        response = await subscriptionService.updateSubscription(
          editingSubscription.value.id,
          subscriptionData,
        )
      } else {
        response = await subscriptionService.addSubscription(subscriptionData)
      }

      savedEditor(t('overview.subscriptions.title'))
      notify.success(response.data.message || t('subscriptions.notify.savedOk'))
      showModal.value = false
      formData.value = createDraft()
      editingSubscription.value = null
      await onSaved()
    } catch (error) {
      saveError.value = error instanceof Error ? error.message : t('subscriptions.notify.saveError')
    } finally {
      isSaving.value = false
    }
  }

  return {
    open,
    editingSubscription,
    setVisible,
    formData,
    fetchModeOptions,
    formErrors,
    isFormValid,
    isSaving,
    saveError,
    showModal,
    isEditing,
    modalTitle,
    saveSubscription,
  }
}
