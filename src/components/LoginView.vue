<template>
  <main class="login-page">
    <form class="login-panel" @submit.prevent="submitLogin">
      <div class="brand login-brand">
        <span class="brand-mark">A</span>
        <div>
          <strong>Airtel Distri</strong>
          <small>Distribution stock login</small>
        </div>
      </div>

      <label>
        Username
        <input v-model.trim="username" type="text" autocomplete="username" required />
      </label>
      <label>
        Password
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>

      <p v-if="error" class="error-text">{{ error }}</p>
      <button class="primary-action" type="submit">Login</button>
    </form>
  </main>
</template>

<script setup>
import { ref } from 'vue';
import { useLedger } from '../composables/useLedger';

const ledger = useLedger();
const username = ref('admin');
const password = ref('');
const error = ref('');

function submitLogin() {
  error.value = ledger.login(username.value, password.value);
}
</script>
