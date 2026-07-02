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
        Email
        <input v-model.trim="email" type="email" autocomplete="email" required />
      </label>
      <label>
        Password
        <input v-model="password" type="password" autocomplete="current-password" required />
      </label>

      <p v-if="error" class="error-text">{{ error }}</p>
      <button class="primary-action" type="submit" :disabled="isLoading">
        {{ isLoading ? 'Signing in…' : 'Login' }}
      </button>
    </form>
  </main>
</template>

<script setup>
import { ref } from 'vue';
import { supabase } from '../lib/supabase.js';

const email = ref('');
const password = ref('');
const error = ref('');
const isLoading = ref(false);

async function submitLogin() {
  error.value = '';
  isLoading.value = true;
  try {
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: email.value,
      password: password.value
    });
    if (authError) {
      error.value = authError.message;
    }
    // On success: App.vue's onAuthStateChange SIGNED_IN handler takes over
  } finally {
    isLoading.value = false;
  }
}
</script>
