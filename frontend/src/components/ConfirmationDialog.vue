<script setup lang="ts">
import { computed } from 'vue'
import { CircleAlert, Info } from '@lucide/vue'
import BaseModal from './BaseModal.vue'
import { useConfirmationStore } from '../stores/confirmation'

const confirmation = useConfirmationStore()
const descriptionId = computed(() => 'confirmation-message-' + confirmation.request?.id)
</script>

<template>
  <BaseModal
    :open="!!confirmation.request"
    :title="confirmation.request?.title ?? ''"
    class="confirmation-modal"
    role="alertdialog"
    :aria-describedby="descriptionId"
    @close="confirmation.cancel"
  >
    <template v-if="confirmation.request">
      <div class="confirmation-body">
        <span
          class="confirmation-symbol"
          :class="{ 'is-danger': confirmation.request.tone === 'danger' }"
          aria-hidden="true"
        >
          <CircleAlert v-if="confirmation.request.tone === 'danger'" :size="23" />
          <Info v-else :size="23" />
        </span>
        <p :id="descriptionId">{{ confirmation.request.message }}</p>
      </div>
      <div class="modal-footer confirmation-actions">
        <button type="button" class="button" autofocus @click="confirmation.cancel">
          {{ confirmation.request.cancelLabel }}
        </button>
        <button
          type="button"
          class="button"
          :class="confirmation.request.tone === 'danger' ? 'button-danger' : 'button-primary'"
          @click="confirmation.answer(true)"
        >
          {{ confirmation.request.confirmLabel }}
        </button>
      </div>
    </template>
  </BaseModal>
</template>
