<template>
  <LoginView v-if="!isAuthenticated" />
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
          <span>{{ currentUser.name }}</span>
          <small>{{ currentUser.role }}</small>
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
import { computed, ref, watch } from 'vue';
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
const currentUserId = ledger.currentUserId;
const isAuthenticated = ledger.isAuthenticated;
const currentUser = ledger.currentUser;
const pendingSales = ledger.pendingSales;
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

const visibleNav = computed(() => navItems.filter((item) => item.roles.includes(ledger.currentUser.value.role)));
const currentTitle = computed(() => navItems.find((item) => item.id === activeView.value)?.label || 'Dashboard');

watch(currentUserId, () => {
  if (!visibleNav.value.some((item) => item.id === activeView.value)) {
    activeView.value = 'dashboard';
  }
});

function logout() {
  ledger.logout();
  activeView.value = 'dashboard';
}
</script>
