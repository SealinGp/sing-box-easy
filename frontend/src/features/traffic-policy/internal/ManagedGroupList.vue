<script setup lang="ts">
import { useFocusTarget } from '../../../shared/ui/useFocusTarget'
import { useI18n } from 'vue-i18n'
import Card from '../../../shared/ui/Card.vue'
import IconButton from '../../../shared/ui/IconButton.vue'
import type { ManagedSnapshot, ManagedGroup } from '../client'

const props = defineProps<{
  snapshot: ManagedSnapshot
  busy: boolean
  editingId?: string
  missingServers: (g: ManagedGroup) => string[]
}>()
defineEmits<{
  edit: [event: Event, group: ManagedGroup]
  remove: [event: Event, group: ManagedGroup]
}>()
const { isFocused } = useFocusTarget(() => !!props.snapshot.groups.length)
const { t } = useI18n()
</script>
<template>
  <div class="space-y-3">
    <Card v-if="!snapshot.groups.length">
      <p>{{ t('managed.noGroups') }}</p>
    </Card>
    <article
      class="space-y-3"
      v-for="g in snapshot.groups"
      :key="g.id"
      :class="{ 'focus-target': isFocused(g.id) }"
    >
      <Card>
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 class="font-semibold">{{ g.name }}</h2>
            <p class="mt-2 text-sm text-text-secondary">
              <template
                v-for="(tag, i) in g.servers"
                :key="tag"
              >
                <span v-if="i">·</span>
                <RouterLink
                  v-if="snapshot.servers.includes(tag)"
                  :to="{ path: '/dashboard/dns/servers', query: { focus: tag } }"
                  class="text-primary underline"
                >
                  {{ tag }}
                </RouterLink>
                <span v-else>{{ tag }}</span>
                → {{ snapshot.dns_paths?.[tag] || t('managed.defaultDial') }}
              </template>
              ·
              {{ g.timeout ? t('lab.seconds', { n: g.timeout }) : t('managed.defaultTimeout') }}
            </p>
            <p class="mt-2 text-sm">
              {{
                t('managed.usedBy', {
                  n: snapshot.policies.filter((p) => p.group_id === g.id).length,
                })
              }}
            </p>
            <div class="mt-1 flex flex-wrap gap-2 text-xs">
              <RouterLink
                v-for="p in snapshot.policies.filter((p) => p.group_id === g.id)"
                :key="p.id"
                class="text-primary underline"
                :to="{ path: '/dashboard/route/policies', query: { policy: p.id } }"
              >
                {{ p.name }}
              </RouterLink>
            </div>
            <p
              v-if="missingServers(g).length"
              role="status"
              class="mt-2 text-sm text-danger"
            >
              {{
                t('managed.missingServers', {
                  names: missingServers(g).join(', '),
                })
              }}
            </p>
          </div>
          <div class="flex gap-1">
            <IconButton
              action="edit"
              :label="t('lab.editNamed', { name: g.name })"
              :disabled="busy || !!editingId"
              :aria-expanded="editingId === g.id"
              @click="$emit('edit', $event, g)"
            />
            <IconButton
              action="delete"
              :label="t('managed.deleteNamed', { name: g.name })"
              :disabled="busy || !!editingId"
              @click="$emit('remove', $event, g)"
            />
          </div>
        </div>
      </Card>
      <Transition name="ui-row">
        <div v-if="editingId === g.id"><slot name="editor" /></div>
      </Transition>
    </article>
  </div>
</template>
