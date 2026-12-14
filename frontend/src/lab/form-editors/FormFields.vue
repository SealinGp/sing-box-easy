<script setup lang="ts">
import { ref } from 'vue'
import FieldSwitch from '../../shared/ui/FieldSwitch.vue'
import { EyeIcon, EyeSlashIcon } from '@heroicons/vue/24/outline'
import FieldHelp from '../../shared/ui/FieldHelp.vue'
import Input from '../../shared/ui/Input.vue'
import TooltipTarget from '../../shared/ui/TooltipTarget.vue'
import type { Draft, Field } from './samples'

defineProps<{ fields: Field[]; draft: Draft; issues: Map<string, string> }>()
const emit = defineEmits<{ edit: [key: string, value: string | boolean] }>()
const revealed = ref(false)
const names: Record<string, string> = {
  direct: '直连',
  proxy: '使用代理',
  route: '转发',
  reject: '拒绝',
  default: '默认',
  drop: '丢弃',
  remote: '远程下载',
  local: '本地文件',
  binary: '二进制 · SRS',
  source: '源文件 · JSON',
  urltest: '自动选择',
  selector: '手动选择',
}
function select(key: string, event: Event) {
  emit('edit', key, (event.target as HTMLSelectElement).value)
}
</script>

<template>
  <div
    class="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(5rem,22%)] items-start gap-x-3 gap-y-3 [@media(min-height:860px)]:gap-y-4 [@media(max-height:780px)]:gap-y-2"
  >
    <div
      v-for="field of fields"
      :key="field.key"
      :class="field.pair || field.control === 'port' ? '' : 'col-span-full'"
      :data-field="field.key"
      class="min-w-0"
    >
      <template v-if="field.control === 'toggle'">
        <FieldSwitch
          :field="field"
          :enabled="!!draft[field.key]"
          @edit="(key, value) => emit('edit', key, value)"
          class="border-b border-border-light pb-2"
        />
        <p
          v-if="field.key === 'tls.insecure' && draft[field.key]"
          class="mt-2 text-sm text-danger"
          role="alert"
        >
          连接将跳过服务器身份验证。
        </p>
      </template>
      <template v-else>
        <div class="mb-1.5 flex min-h-5 items-center gap-1">
          <label
            :for="field.key"
            class="text-sm font-medium"
          >
            {{ field.label }}
          </label>
          <span
            v-if="field.required"
            aria-hidden="true"
            class="text-danger"
          >
            *
          </span>
          <FieldHelp
            v-if="field.hint"
            :label="field.label"
            :text="field.hint"
          />
        </div>
        <div
          v-if="field.choices"
          class="relative"
        >
          <select
            :id="field.key"
            :value="draft[field.key]"
            :required="field.required"
            :aria-invalid="issues.has(field.key)"
            class="h-10 w-full cursor-pointer px-3 text-base"
            @change="select(field.key, $event)"
          >
            <option
              v-for="option in field.choices"
              :key="option"
              :value="option"
            >
              {{ names[option] ?? option }}
            </option>
          </select>
        </div>
        <div
          v-else
          class="relative"
        >
          <Input
            :id="field.key"
            :model-value="String(draft[field.key] ?? '')"
            :placeholder="
              field.control === 'duration'
                ? '30s, 5m'
                : field.control === 'list'
                  ? '多个值用逗号分隔'
                  : field.key
            "
            :type="field.control === 'secret' && !revealed ? 'password' : 'text'"
            :inputmode="field.control === 'port' ? 'numeric' : undefined"
            :error="issues.get(field.key)"
            :required="field.required"
            autocomplete="off"
            class="[&_input]:h-10 [&_input]:px-3 [&_input]:text-base"
            :class="{ '[&_input]:pr-12': field.control === 'secret' }"
            @update:model-value="emit('edit', field.key, String($event))"
          />
          <TooltipTarget
            v-if="field.control === 'secret'"
            as="button"
            type="button"
            :aria-label="revealed ? '隐藏密码' : '显示密码'"
            :text="revealed ? '隐藏密码' : '显示密码'"
            :aria-pressed="revealed"
            class="absolute top-0 right-0 grid size-10 cursor-pointer place-items-center rounded-control text-text-secondary hover:text-primary focus-visible:outline-2 focus-visible:outline-primary"
            @click="revealed = !revealed"
          >
            <component
              :is="revealed ? EyeSlashIcon : EyeIcon"
              class="size-5"
              aria-hidden="true"
            />
          </TooltipTarget>
        </div>
      </template>
    </div>
  </div>
</template>
