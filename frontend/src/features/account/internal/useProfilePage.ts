import { ref, onMounted, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useConfirm } from '../../../shared/ui/useConfirm'
import { userService } from '../client'
import type { User } from '../model'

export function useProfilePage() {
  const { t } = useI18n()
  const { confirm } = useConfirm()

  const currentUser = ref<User | null>(null)
  const users = ref<User[]>([])
  const activeTab = ref<'profile' | 'users'>('profile')

  // Loading states
  const profileLoading = ref(false)
  const usersLoading = ref(false)

  // Messages
  const successMsg = ref('')
  const errorMsg = ref('')

  // Profile Form
  const profileUsername = ref('')
  const profilePassword = ref('')
  const profileConfirmPassword = ref('')

  // Admin Create/Edit Forms
  const showAddUserModal = ref(false)
  const showEditUserModal = ref(false)

  const newUserUsername = ref('')
  const newUserPassword = ref('')
  const newUserRole = ref<'admin' | 'viewer'>('viewer')

  const editingUser = ref<User | null>(null)
  const editingUsername = ref('')
  const editingPassword = ref('')
  const editingRole = ref<'admin' | 'viewer'>('viewer')

  // Role choices for the create/edit user dropdowns. Computed so the labels
  // re-render when the active locale changes.
  const roleOptions = computed<{ value: 'admin' | 'viewer'; label: string }[]>(() => [
    { value: 'viewer', label: t('profile.modals.roleViewerDesc') },
    { value: 'admin', label: t('profile.modals.roleAdminDesc') },
  ])

  const fetchProfile = async () => {
    profileLoading.value = true
    try {
      const user = await userService.getMe()
      currentUser.value = user
      profileUsername.value = user.username
    } catch (err: any) {
      errorMsg.value = err.message || t('profile.toast.loadProfileFailed')
    } finally {
      profileLoading.value = false
    }
  }

  const fetchUsers = async () => {
    if (currentUser.value?.role !== 'admin') return
    usersLoading.value = true
    try {
      users.value = await userService.listUsers()
    } catch (err: any) {
      errorMsg.value = err.message || t('profile.toast.loadUsersFailed')
    } finally {
      usersLoading.value = false
    }
  }

  const handleUpdateProfile = async () => {
    if (!currentUser.value) return
    if (profilePassword.value && profilePassword.value !== profileConfirmPassword.value) {
      errorMsg.value = t('profile.validation.passwordMismatch')
      return
    }

    successMsg.value = ''
    errorMsg.value = ''
    profileLoading.value = true

    try {
      const updated = await userService.updateUser(currentUser.value.id, {
        username: profileUsername.value,
        password: profilePassword.value || undefined,
      })
      currentUser.value = updated
      profilePassword.value = ''
      profileConfirmPassword.value = ''
      successMsg.value = t('profile.toast.profileUpdated')
      setTimeout(() => {
        successMsg.value = ''
      }, 3000)
    } catch (err: any) {
      errorMsg.value = err.message || t('profile.toast.updateUserFailed')
    } finally {
      profileLoading.value = false
    }
  }

  const handleAddUser = async () => {
    if (!newUserUsername.value || !newUserPassword.value) {
      errorMsg.value = t('profile.validation.requiredFields')
      return
    }

    successMsg.value = ''
    errorMsg.value = ''
    usersLoading.value = true

    try {
      await userService.createUser({
        username: newUserUsername.value,
        password: newUserPassword.value,
        role: newUserRole.value,
      })
      successMsg.value = t('profile.toast.userCreated', { username: newUserUsername.value })
      newUserUsername.value = ''
      newUserPassword.value = ''
      newUserRole.value = 'viewer'
      showAddUserModal.value = false
      await fetchUsers()
      setTimeout(() => {
        successMsg.value = ''
      }, 3000)
    } catch (err: any) {
      errorMsg.value = err.message || t('profile.toast.createUserFailed')
    } finally {
      usersLoading.value = false
    }
  }

  const startEditUser = (user: User) => {
    editingUser.value = user
    editingUsername.value = user.username
    editingPassword.value = ''
    editingRole.value = user.role
    showEditUserModal.value = true
  }

  const handleEditUser = async () => {
    if (!editingUser.value) return

    successMsg.value = ''
    errorMsg.value = ''
    usersLoading.value = true

    try {
      await userService.updateUser(editingUser.value.id, {
        username: editingUsername.value,
        password: editingPassword.value || undefined,
        role: editingRole.value,
      })
      successMsg.value = t('profile.toast.userUpdated', { username: editingUsername.value })
      showEditUserModal.value = false
      editingUser.value = null
      await fetchUsers()
      setTimeout(() => {
        successMsg.value = ''
      }, 3000)
    } catch (err: any) {
      errorMsg.value = err.message || t('profile.toast.updateUserFailed')
    } finally {
      usersLoading.value = false
    }
  }

  const handleDeleteUser = async (user: User) => {
    if (
      !(await confirm({
        message: t('profile.toast.deleteUserConfirm', { username: user.username }),
        confirmLabel: t('common.delete'),
        action: 'delete',
        tone: 'danger',
      }))
    )
      return

    successMsg.value = ''
    errorMsg.value = ''
    usersLoading.value = true

    try {
      await userService.deleteUser(user.id)
      successMsg.value = t('profile.toast.userDeleted', { username: user.username })
      await fetchUsers()
      setTimeout(() => {
        successMsg.value = ''
      }, 3000)
    } catch (err: any) {
      errorMsg.value = err.message || t('profile.toast.deleteUserFailed')
    } finally {
      usersLoading.value = false
    }
  }

  onMounted(async () => {
    await fetchProfile()
    if (currentUser.value?.role === 'admin') {
      await fetchUsers()
    }
  })

  const isAdmin = computed(() => currentUser.value?.role === 'admin')

  const formatDate = (dateStr: string) => {
    if (!dateStr) return 'N/A'
    try {
      return new Date(dateStr).toLocaleString()
    } catch {
      return dateStr
    }
  }

  return {
    currentUser,
    users,
    activeTab,
    profileLoading,
    successMsg,
    errorMsg,
    profileUsername,
    profilePassword,
    profileConfirmPassword,
    showAddUserModal,
    showEditUserModal,
    newUserUsername,
    newUserPassword,
    newUserRole,
    editingUser,
    editingUsername,
    editingPassword,
    editingRole,
    roleOptions,
    handleUpdateProfile,
    handleAddUser,
    startEditUser,
    handleEditUser,
    handleDeleteUser,
    isAdmin,
    formatDate,
  }
}
