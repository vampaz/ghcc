<template>
  <div v-if="errors.length > 0" class="error-group" role="alert">
    <template v-if="errors.length === 1">
      <p class="error-group-single">
        <strong>{{ errors[0]!.label }}:</strong>
        {{ errors[0]!.message }}
      </p>
    </template>
    <template v-else>
      <button
        type="button"
        class="error-group-toggle"
        :aria-expanded="open ? 'true' : 'false'"
        :aria-controls="listId"
        @click.stop="open = !open"
      >
        <span class="error-group-summary">
          <span class="error-group-count">{{ errors.length }} actions failed</span>
          <span class="error-group-first">{{ errors[0]!.message }}</span>
        </span>
        <span class="error-group-hint" aria-hidden="true">
          {{ open ? 'Hide details' : 'Show details' }}
        </span>
      </button>
      <ul v-show="open" :id="listId" class="error-group-list">
        <li v-for="error in errors" :key="`${error.label}:${error.message}`">
          <strong>{{ error.label }}:</strong>
          {{ error.message }}
        </li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
import { ref, useId } from 'vue';

interface GroupedError {
  label: string;
  message: string;
}

const props = defineProps<{ errors: GroupedError[] }>();

const listId = `error-group-${useId()}`;
const open = ref(false);
</script>

<style scoped>
.error-group {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  padding: 0.4rem 0.55rem;
  border: 1px solid color-mix(in srgb, var(--accent-red) 45%, transparent);
  border-radius: 0.375rem;
  background-color: var(--accent-red-bg);
  color: var(--accent-red);
  font-size: 0.75rem;
}

.error-group-single {
  margin: 0;
}

.error-group-toggle {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: left;
  cursor: pointer;
}

.error-group-summary {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
}

.error-group-count {
  font-weight: 700;
}

.error-group-first {
  overflow-wrap: anywhere;
}

.error-group-hint {
  flex: none;
  font-weight: 600;
  text-decoration: underline;
}

.error-group-list {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  margin: 0;
  padding-inline-start: 1rem;
}

@media (prefers-reduced-motion: no-preference) {
  .error-group-hint {
    transition: opacity 120ms ease;
  }
}
</style>
