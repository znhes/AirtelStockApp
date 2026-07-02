<template>
  <!-- Full-screen loading overlay -->
  <div v-if="isLoading" class="loading-overlay" aria-live="polite" aria-label="Loading">
    <div class="loading-spinner">Loading…</div>
  </div>

  <LoginView v-else-if="!isAuthenticated" />
  <div v-else class="app-shell">
    <aside class="sidebar">
      <div class="brand">
        <span class="brand-mark">A</span>
        <div>
          <strong>Airtel Distri</strong>
          <small>Daily stock ledger</small>
        </div>
      </div>

      <nav class="nav-list" aria-label="Main navigation">
        <button
          v-for="item in visibleNav"
          :key="item.id"
          class="nav-button"
          :class="{ active: activeView === item.id }"
          type="button"
          @click="activeView = item.id"
        >
          <span>{{ item.icon }}</span>
          {{ item.label }}
          <b v-if="item.id === 'approvals' && pendingSales.length">{{ pendingSales.length }}</b>
        </button>
      </nav>
    </aside>

    <main class="main-panel">
      <header class="topbar">
        <div>
          <p class="eyebrow">Amount + SIM stock workflow</p>
          <h1>{{ currentTitle }}</h1>
        </div>

        <div class="user-menu">
          <span>{{ currentUser?.name }}</span>
          <small>{{ currentUser?.role }}</small>
          <button type="button" class="secondary-action" @click="logout">Logout</button>
        </div>
      </header>

      <DashboardView v-if="activeView === 'dashboard'" />
      <DailyStockView v-else-if="activeView === 'dailyStock'" />
      <AllocationView v-else-if="activeView === 'allocation'" />
      <FscSaleView v-else-if="activeView === 'fscSale'" />
      <ApprovalsView v-else-if="activeView === 'approvals'" />
      <ReportsView v-else-if="activeView === 'reports'" />
      <UserManagementView v-else-if="activeView === 'users'" />
    </main>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue';
import { supabase } from './lib/supabase.js';
import { useLedger } from './composables/useLedger';
import DashboardView from './components/DashboardView.vue';
import DailyStockView from './components/DailyStockView.vue';
import AllocationView from './components/AllocationView.vue';
import FscSaleView from './components/FscSaleView.vue';
import ApprovalsView from './components/ApprovalsView.vue';
import ReportsView from './components/ReportsView.vue';
import UserManagementView from './components/UserManagementView.vue';
import LoginView from './components/LoginView.vue';

const ledger = useLedger();
const { isLoading, fetchAll, setCurrentUser, pendingSales, currentUser } = ledger;

const isAuthenticated = ref(false);
const activeView = ref('dashboard');

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'D', roles: ['Admin', 'Manager', 'Approver', 'FSC'] },
  { id: 'dailyStock', label: 'Daily Stock', icon: '+', roles: ['Admin', 'Manager'] },
  { id: 'allocation', label: 'Allocate To FSC', icon: '>', roles: ['Admin', 'Manager'] },
  { id: 'fscSale', label: 'FSC Daily Sale', icon: 'S', roles: ['Admin', 'Manager', 'Approver', 'FSC'] },
  { id: 'approvals', label: 'Approvals', icon: '!', roles: ['Admin', 'Manager', 'Approver'] },
  { id: 'reports', label: 'Reports', icon: 'R', roles: ['Admin', 'Manager', 'Approver'] },
  { id: 'users', label: 'Users', icon: 'U', roles: ['Admin'] }
];

const visibleNav = computed(() =>
  navItems.filter((item) => item.roles.includes(currentUser.value?.role))
);
const currentTitle = computed(
  () => navItems.find((item) => item.id === activeView.value)?.label || 'Dashboard'
);

function buildCurrentUser(session, profileRole) {
  if (!session) return null;
  // Prefer the role from the profiles table (profileRole) over user_metadata.role,
  // because manually-created Supabase Auth users won't have user_metadata.role set.
  const role = profileRole || session.user.user_metadata?.role || 'FSC';
  return {
    id: session.user.id,
    name: session.user.user_metadata?.display_name || session.user.email,
    role
  };
}

async function initSession(session) {
  // Set a temporary user object so isAuthenticated flips and loading starts
  setCurrentUser(buildCurrentUser(session, null));
  isAuthenticated.value = true;
  // fetchAll loads profiles into state.users
  await fetchAll();
  // Now look up the real role from the profiles table
  const { state } = ledger;
  const profile = state.users.find((u) => u.id === session.user.id);
  const user = buildCurrentUser(session, profile?.role);
  setCurrentUser(user);
  // Redirect if the current view is not accessible for this role
  if (!visibleNav.value.some((item) => item.id === activeView.value)) {
    activeView.value = 'dashboard';
  }
}

onMounted(async () => {
  // Restore existing session without requiring re-login
  const { data: { session } } = await supabase.auth.getSession();
  if (session) {
    await initSession(session);
  }

  // Single source of truth for auth state
  supabase.auth.onAuthStateChange(async (event, session) => {
    if (event === 'SIGNED_IN' && session) {
      await initSession(session);
    } else if (event === 'SIGNED_OUT') {
      isAuthenticated.value = false;
      setCurrentUser(null);
      activeView.value = 'dashboard';
    }
  });
});

async function logout() {
  await supabase.auth.signOut();
  // SIGNED_OUT event fires and cleans up state automatically
}
</script>

<style>
.loading-overlay {
  position: fixed;
  inset: 0;
  z-index: 9999;
  display: flex;
  align-items: center;
  justify-content: center;
  background: rgba(255, 255, 255, 0.85);
}

.loading-spinner {
  font-size: 1.25rem;
  font-weight: 600;
  color: #e40000;
  animation: pulse 1.2s ease-in-out infinite;
}

@keyframes pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.4; }
}
</style>
