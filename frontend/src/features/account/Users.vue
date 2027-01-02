<script setup lang="ts">
import IconButton from '../../shared/ui/IconButton.vue'

import { ref, onMounted, watch, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { User } from './model'
import Button from '../../shared/ui/Button.vue'
import Input from '../../shared/ui/Input.vue'
import Badge from '../../shared/ui/Badge.vue'
import Table from '../../shared/ui/Table.vue'
import { PlusIcon } from '@heroicons/vue/24/outline'
import { userService } from './client'
import { useToast } from 'primevue/usetoast'
import { ContextPanel, Select } from '../../shared/ui/volt'

const users = ref<User[]>([])
const loading = ref(false)
const toast = useToast()
const { t } = useI18n()

// Modal state
const showModal = ref(false)
const isEditMode = ref(false)
const currentUserId = ref<number | null>(null)
const currentUser = ref<{
  username: string
  password?: string
  role: 'admin' | 'viewer'
}>({
  username: '',
  password: '',
  role: 'viewer',
})

const roleOptions = computed(() => [
  { value: 'admin', label: t('users.form.roles.admin') },
  { value: 'viewer', label: t('users.form.roles.viewer') },
])

// Delete confirmation
const showDeleteConfirm = ref(false)
const deletingUser = ref<User | null>(null)

const fetchUsers = async () => {
  loading.value = true
  try {
    const data = await userService.listUsers()
    users.value = data || []
  } catch (err: any) {
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('users.toast.fetchFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

const openAddModal = () => {
  isEditMode.value = false
  currentUserId.value = null
  currentUser.value = {
    username: '',
    password: '',
    role: 'viewer',
  }
  showModal.value = true
}

const openEditModal = (user: User) => {
  isEditMode.value = true
  currentUserId.value = user.id
  currentUser.value = {
    username: user.username,
    password: '',
    role: user.role,
  }
  showModal.value = true
}

const closeModal = () => {
  showModal.value = false
}

const handleSave = async () => {
  // Validation
  if (!currentUser.value.username?.trim()) {
    toast.add({
      severity: 'error',
      summary: t('users.validation.title'),
      detail: t('users.validation.usernameRequired'),
      life: 3000,
    })
    return
  }

  if (!isEditMode.value && !currentUser.value.password?.trim()) {
    toast.add({
      severity: 'error',
      summary: t('users.validation.title'),
      detail: t('users.validation.passwordRequired'),
      life: 3000,
    })
    return
  }

  loading.value = true
  try {
    const payload: any = {
      username: currentUser.value.username,
      role: currentUser.value.role,
    }
    if (currentUser.value.password) {
      payload.password = currentUser.value.password
    }

    if (isEditMode.value && currentUserId.value !== null) {
      await userService.updateUser(currentUserId.value, payload)
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('users.toast.updatedOk'),
        life: 3000,
      })
    } else {
      await userService.createUser(payload)
      toast.add({
        severity: 'success',
        summary: t('common.success'),
        detail: t('users.toast.addedOk'),
        life: 3000,
      })
    }
    closeModal()
    await fetchUsers()
  } catch (err: any) {
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('users.toast.saveFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

const openDeleteConfirm = (user: User) => {
  deletingUser.value = user
  showDeleteConfirm.value = true
}

const closeDeleteConfirm = () => {
  showDeleteConfirm.value = false
  deletingUser.value = null
}

const handleDelete = async () => {
  if (!deletingUser.value) return

  loading.value = true
  try {
    await userService.deleteUser(deletingUser.value.id)
    toast.add({
      severity: 'success',
      summary: t('common.success'),
      detail: t('users.toast.deletedOk'),
      life: 3000,
    })
    closeDeleteConfirm()
    await fetchUsers()
  } catch (err: any) {
    toast.add({
      severity: 'error',
      summary: t('common.error'),
      detail: err.message || t('users.toast.deleteFailed'),
      life: 3000,
    })
  } finally {
    loading.value = false
  }
}

// Watch for modal close to reset form state
watch(showModal, (newValue) => {
  if (!newValue) {
    setTimeout(() => {
      currentUser.value = {
        username: '',
        password: '',
        role: 'viewer',
      }
    }, 300)
  }
})

watch(showDeleteConfirm, (newValue) => {
  if (!newValue) {
    setTimeout(() => {
      deletingUser.value = null
    }, 300)
  }
})

onMounted(fetchUsers)
</script>

<template>
  <div class="page-shell">
    <div class="flex justify-between items-center mb-4 max-md:mb-2 max-md:gap-2">
      <h2 class="text-3xl font-bold text-gray-900 dark:text-gray-100 max-md:sr-only">
        {{ $t('users.title') }}
      </h2>
      <Button
        @click="openAddModal"
        variant="primary"
      >
        <PlusIcon class="h-5 w-5 mr-2" />
        {{ $t('users.add') }}
      </Button>
    </div>

    <div class="table-surface">
      <Table
        :loading="loading && users.length === 0"
        :empty="users.length === 0"
      >
        <template #empty>
          <p class="text-gray-500 dark:text-gray-500 mb-3">{{ $t('users.empty') }}</p>
          <Button
            @click="openAddModal"
            variant="primary"
            size="sm"
          >
            <PlusIcon class="h-4 w-4 mr-1.5" />
            {{ $t('users.addFirst') }}
          </Button>
        </template>

        <template #head>
          <th>{{ $t('users.table.username') }}</th>
          <th>{{ $t('users.table.role') }}</th>
          <th class="col-actions">{{ $t('users.table.actions') }}</th>
        </template>

        <tr
          v-for="user in users"
          :key="user.id"
        >
          <td class="font-medium text-gray-900 dark:text-gray-100">{{ user.username }}</td>
          <td>
            <Badge :variant="user.role === 'admin' ? 'success' : 'info'">
              {{ $t(`users.form.roles.${user.role}`) }}
            </Badge>
          </td>
          <td class="col-actions font-medium">
            <div class="flex items-center justify-end gap-1">
              <IconButton
                action="edit"
                @click="openEditModal(user)"
              />
              <IconButton
                action="delete"
                @click="openDeleteConfirm(user)"
              />
            </div>
          </td>
        </tr>
      </Table>
    </div>

    <!-- Add/Edit Modal -->
    <ContextPanel
      :visible="showModal"
      :draft="currentUser"
      @update:visible="
        (v: boolean) => {
          if (!v) closeModal()
        }
      "
      :header="isEditMode ? $t('users.modal.edit') : $t('users.modal.add')"
      modal
      class="w-full max-w-lg"
    >
      <div class="space-y-4">
        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('users.form.username') }}
          </label>
          <Input
            v-model="currentUser.username"
            :placeholder="$t('users.form.usernamePlaceholder')"
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('users.form.password') }}
          </label>
          <Input
            v-model="currentUser.password"
            type="password"
            :placeholder="
              isEditMode
                ? $t('users.form.passwordPlaceholder')
                : $t('users.form.passwordRequiredPlaceholder')
            "
          />
        </div>

        <div>
          <label class="block text-sm font-medium text-gray-700 dark:text-gray-300 mb-1">
            {{ $t('users.form.role') }}
          </label>
          <Select
            class="w-full"
            v-model="currentUser.role"
            :options="roleOptions"
            optionLabel="label"
            optionValue="value"
          />
        </div>
      </div>

      <template #footer>
        <Button
          @click="closeModal"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <Button
          @click="handleSave"
          variant="primary"
          :disabled="loading"
        >
          {{ isEditMode ? $t('common.update') : $t('common.add') }}
        </Button>
      </template>
    </ContextPanel>

    <!-- Delete Confirmation Modal -->
    <ContextPanel
      :visible="showDeleteConfirm"
      @update:visible="
        (v: boolean) => {
          if (!v) closeDeleteConfirm()
        }
      "
      :header="$t('users.del.title')"
      modal
      class="w-full max-w-md"
    >
      <p class="text-gray-700 dark:text-gray-300">
        {{ $t('users.del.confirm', { username: deletingUser?.username }) }}
      </p>

      <template #footer>
        <Button
          @click="closeDeleteConfirm"
          variant="secondary"
        >
          {{ $t('common.cancel') }}
        </Button>
        <IconButton
          action="delete"
          @click="handleDelete"
          :disabled="loading"
        />
      </template>
    </ContextPanel>
  </div>
</template>
