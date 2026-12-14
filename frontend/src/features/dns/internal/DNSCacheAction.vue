<script setup lang="ts">
import { ref } from 'vue'
import Button from '../../../shared/ui/Button.vue'
import { dnsService } from '../client'
const props = defineProps<{ target: 'core' | 'dnsmasq' }>()
const emit = defineEmits<{ flushed: [] }>()
const busy = ref(false),
  done = ref(false),
  error = ref('')
async function flush() {
  if (busy.value) return
  busy.value = true
  done.value = false
  error.value = ''
  try {
    await dnsService.flushCache(props.target)
    done.value = true
    emit('flushed')
  } catch (e) {
    error.value = e instanceof Error ? e.message : String(e)
  } finally {
    busy.value = false
  }
}
</script>
<template>
  <div class="space-y-1">
    <Button
      :loading="busy"
      variant="secondary"
      size="sm"
      @click="flush"
    >
      {{ $t(target === 'core' ? 'dns.verify.flushCore' : 'dns.verify.flushLan') }}
    </Button>
    <p
      v-if="done"
      role="status"
      class="text-sm"
    >
      {{ $t('dns.verify.flushed') }}
    </p>
    <p
      v-if="error"
      role="alert"
      class="text-sm text-danger"
    >
      {{ error }}
    </p>
  </div>
</template>
