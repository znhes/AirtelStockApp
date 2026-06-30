<template>
  <label>
    {{ label }}
    <input
      :value="modelValue"
      :type="type"
      :min="type === 'number' ? 0 : undefined"
      required
      @input="$emit('update:modelValue', $event.target.value)"
    />
  </label>
</template>

<script setup>
defineProps({
  modelValue: { type: [String, Number], default: '' },
  label: { type: String, required: true },
  type: { type: String, default: 'number' }
});

defineEmits(['update:modelValue']);
</script>
