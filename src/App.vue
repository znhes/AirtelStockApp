<template>
  <div class="app-shell">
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

        <label class="role-picker">
          <span>Signed in as</span>
          <select v-model="currentUserId">
            <option v-for="user in users" :key="user.id" :value="user.id">
              {{ user.name }} - {{ user.role }}
            </option>
          </select>
        </label>
      </header>

      <section v-if="activeView === 'dashboard'" class="view-grid dashboard-grid">
        <article class="metric-card">
          <span>Main closing amount</span>
          <strong>{{ money(mainClosingAmount) }}</strong>
          <small>After manager allocations</small>
        </article>
        <article class="metric-card">
          <span>Main closing SIM</span>
          <strong>{{ mainClosingSim }}</strong>
          <small>Available SIM balance</small>
        </article>
        <article class="metric-card success">
          <span>Approved sale</span>
          <strong>{{ money(approvedSaleAmount) }}</strong>
          <small>Only approved FSC reports</small>
        </article>
        <article class="metric-card warning">
          <span>Total short</span>
          <strong>{{ money(totalShortAmount) }}</strong>
          <small>Carry-forward outstanding</small>
        </article>

        <section class="panel wide">
          <div class="section-head">
            <div>
              <h2>FSC Balance Summary</h2>
              <p>Latest allocation, approved closing, and short balance by FSC.</p>
            </div>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>FSC</th>
                  <th>Opening</th>
                  <th>Allocated Amount</th>
                  <th>Sale Total</th>
                  <th>Closing</th>
                  <th>SIM Closing</th>
                  <th>Short</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in fscSummary" :key="row.fscId">
                  <td>{{ getUserName(row.fscId) }}</td>
                  <td>{{ money(row.openingBalance) }}</td>
                  <td>{{ money(row.allocatedAmount) }}</td>
                  <td>{{ money(row.saleTotal) }}</td>
                  <td>{{ money(row.closingBalance) }}</td>
                  <td>{{ row.closingSim }}</td>
                  <td>{{ money(row.shortAmount) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </section>

      <section v-else-if="activeView === 'dailyStock'" class="view-grid">
        <form class="panel form-panel" @submit.prevent="saveDailyStock">
          <div class="section-head">
            <div>
              <h2>{{ editingDailyStockId ? 'Edit Daily Stock' : 'Add Daily Stock' }}</h2>
              <p>One manager stock entry per date.</p>
            </div>
            <button v-if="editingDailyStockId" type="button" class="secondary-action" @click="resetDailyStockForm">
              Cancel
            </button>
          </div>

          <div class="form-grid">
            <NumberField v-model="dailyStockForm.date" label="Date" type="date" />
            <NumberField v-model.number="dailyStockForm.openingAmount" label="Opening Amount" />
            <NumberField v-model.number="dailyStockForm.flexy" label="Flexy" />
            <NumberField v-model.number="dailyStockForm.flexyClaim1" label="Flexy Claim 1" />
            <NumberField v-model.number="dailyStockForm.flexyClaim2" label="Flexy Claim 2" />
            <NumberField v-model.number="dailyStockForm.sim" label="SIM Count" />
          </div>

          <div class="balance-strip">
            <span>Total today balance</span>
            <strong>{{ money(dailyStockTotal(dailyStockForm)) }}</strong>
            <span>Closing after allocation</span>
            <strong>{{ money(mainClosingForDate(dailyStockForm.date)) }}</strong>
          </div>

          <p v-if="dailyStockError" class="error-text">{{ dailyStockError }}</p>
          <button class="primary-action" type="submit">{{ editingDailyStockId ? 'Update Stock' : 'Save Stock' }}</button>
        </form>

        <section class="panel list-panel">
          <div class="section-head">
            <h2>Daily Stock List</h2>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Opening</th>
                  <th>Flexy</th>
                  <th>Claim 1</th>
                  <th>Claim 2</th>
                  <th>SIM</th>
                  <th>Total</th>
                  <th>Closing</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in sortedDailyStocks" :key="row.id">
                  <td>{{ row.date }}</td>
                  <td>{{ money(row.openingAmount) }}</td>
                  <td>{{ money(row.flexy) }}</td>
                  <td>{{ money(row.flexyClaim1) }}</td>
                  <td>{{ money(row.flexyClaim2) }}</td>
                  <td>{{ row.sim }}</td>
                  <td>{{ money(dailyStockTotal(row)) }}</td>
                  <td>{{ money(mainClosingForDate(row.date)) }}</td>
                  <td class="row-actions">
                    <button type="button" @click="editDailyStock(row)">Edit</button>
                    <button type="button" @click="deleteDailyStock(row.id)">Delete</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </section>

      <section v-else-if="activeView === 'allocation'" class="view-grid">
        <form class="panel form-panel" @submit.prevent="saveAllocation">
          <div class="section-head">
            <div>
              <h2>{{ editingAllocationId ? 'Edit Allocation' : 'Allocate Stock To FSC' }}</h2>
              <p>Allocation amount and SIM are deducted from main stock.</p>
            </div>
            <button v-if="editingAllocationId" type="button" class="secondary-action" @click="resetAllocationForm">
              Cancel
            </button>
          </div>

          <div class="form-grid">
            <NumberField v-model="allocationForm.date" label="Date" type="date" />
            <label>
              FSC
              <select v-model="allocationForm.fscId" required>
                <option v-for="user in fscUsers" :key="user.id" :value="user.id">{{ user.name }}</option>
              </select>
            </label>
            <NumberField v-model.number="allocationForm.openingBalance" label="Opening Balance" />
            <NumberField v-model.number="allocationForm.autoRefill1" label="Auto Refill Amount 1" />
            <NumberField v-model.number="allocationForm.autoRefill2" label="Auto Refill Amount 2" />
            <NumberField v-model.number="allocationForm.autoRefill3" label="Auto Refill Amount 3" />
            <NumberField v-model.number="allocationForm.ecManual1" label="EC Manual 1" />
            <NumberField v-model.number="allocationForm.ecManual2" label="EC Manual 2" />
            <NumberField v-model.number="allocationForm.sim" label="SIM Count" />
          </div>

          <div class="balance-strip">
            <span>Total FSC balance</span>
            <strong>{{ money(allocationTotalBalance(allocationForm)) }}</strong>
            <span>Main amount after save</span>
            <strong>{{ money(projectedMainAfterAllocation) }}</strong>
            <span>Main SIM after save</span>
            <strong>{{ projectedMainSimAfterAllocation }}</strong>
          </div>

          <p v-if="allocationError" class="error-text">{{ allocationError }}</p>
          <button class="primary-action" type="submit">
            {{ editingAllocationId ? 'Update Allocation' : 'Save Allocation' }}
          </button>
        </form>

        <section class="panel list-panel">
          <div class="section-head">
            <h2>Allocation List</h2>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>FSC Name</th>
                  <th>Opening</th>
                  <th>Total Amount</th>
                  <th>SIM Count</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in sortedAllocations" :key="row.id">
                  <td>{{ row.date }}</td>
                  <td>{{ getUserName(row.fscId) }}</td>
                  <td>{{ money(row.openingBalance) }}</td>
                  <td>{{ money(allocationTotalAmount(row)) }}</td>
                  <td>{{ row.sim }}</td>
                  <td class="row-actions">
                    <button type="button" @click="editAllocation(row)">Edit</button>
                    <button type="button" @click="deleteAllocation(row.id)">Delete</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </section>

      <section v-else-if="activeView === 'fscSale'" class="view-grid">
        <form class="panel form-panel" @submit.prevent="saveSaleDraft">
          <div class="section-head">
            <div>
              <h2>{{ editingSaleId ? 'Edit FSC Sale' : 'FSC Daily Sale' }}</h2>
              <p>Manager allocation is read-only. FSC enters closing and collected sale amount.</p>
            </div>
            <button v-if="editingSaleId" type="button" class="secondary-action" @click="resetSaleForm">Cancel</button>
          </div>

          <div class="form-grid">
            <NumberField v-model="saleForm.date" label="Date" type="date" />
            <label>
              FSC
              <select v-model="saleForm.fscId" :disabled="currentUser.role === 'FSC'" required>
                <option v-for="user in fscUsers" :key="user.id" :value="user.id">{{ user.name }}</option>
              </select>
            </label>
          </div>

          <div v-if="selectedAllocation" class="readonly-grid">
            <ReadOnly label="Opening Balance" :value="money(selectedAllocation.openingBalance)" />
            <ReadOnly label="Auto Refill 1" :value="money(selectedAllocation.autoRefill1)" />
            <ReadOnly label="Auto Refill 2" :value="money(selectedAllocation.autoRefill2)" />
            <ReadOnly label="Auto Refill 3" :value="money(selectedAllocation.autoRefill3)" />
            <ReadOnly label="EC Manual 1" :value="money(selectedAllocation.ecManual1)" />
            <ReadOnly label="EC Manual 2" :value="money(selectedAllocation.ecManual2)" />
            <ReadOnly label="SIM Count" :value="selectedAllocation.sim" />
            <ReadOnly label="Previous Short" :value="money(previousShortForSaleForm)" />
          </div>
          <div v-else class="empty-state">No manager allocation found for this date and FSC.</div>

          <div class="form-grid sale-entry-grid">
            <NumberField v-model.number="saleForm.closingBalance" label="Closing Balance" />
            <NumberField v-model.number="saleForm.closingSim" label="Closing SIM Count" />
            <ReadOnly label="Today Sale Total" :value="money(computedSaleTotal)" />
            <NumberField v-model.number="saleForm.saleAmount" label="Sale Amount Received" />
            <ReadOnly label="Short Carry Forward" :value="money(computedShortAmount)" />
            <label class="span-2">
              Remarks
              <textarea v-model.trim="saleForm.remarks" rows="3"></textarea>
            </label>
          </div>

          <p v-if="saleError" class="error-text">{{ saleError }}</p>
          <div class="button-row">
            <button class="secondary-action" type="submit">Save Draft</button>
            <button class="primary-action inline" type="button" @click="submitSale">Submit</button>
          </div>
        </form>

        <section class="panel list-panel">
          <div class="section-head">
            <h2>{{ currentUser.role === 'FSC' ? 'My Sale Reports' : 'FSC Sale Reports' }}</h2>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>FSC</th>
                  <th>Sale Total</th>
                  <th>Sale Amount</th>
                  <th>Short</th>
                  <th>Closing</th>
                  <th>SIM Closing</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in visibleSales" :key="row.id">
                  <td>{{ row.date }}</td>
                  <td>{{ getUserName(row.fscId) }}</td>
                  <td>{{ money(row.saleTotal) }}</td>
                  <td>{{ money(row.saleAmount) }}</td>
                  <td>{{ money(row.shortAmount) }}</td>
                  <td>{{ money(row.closingBalance) }}</td>
                  <td>{{ row.closingSim }}</td>
                  <td><span class="status-pill" :class="row.status.toLowerCase()">{{ row.status }}</span></td>
                  <td class="row-actions">
                    <button v-if="row.status === 'Draft'" type="button" @click="editSale(row)">Edit</button>
                    <button v-if="row.status === 'Draft'" type="button" @click="deleteSale(row.id)">Delete</button>
                    <button v-if="row.status === 'Draft'" type="button" @click="submitDraft(row.id)">Submit</button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </section>

      <section v-else-if="activeView === 'approvals'" class="view-grid">
        <section class="panel wide">
          <div class="section-head">
            <div>
              <h2>Pending Sale Approvals</h2>
              <p>Approved reports reflect in total sale. Short remains informational for manager follow-up.</p>
            </div>
          </div>

          <div v-if="!pendingSales.length" class="empty-state">No pending sales to review.</div>
          <div v-else class="approval-list">
            <article v-for="sale in pendingSales" :key="sale.id" class="approval-card">
              <div>
                <strong>{{ getUserName(sale.fscId) }}</strong>
                <span>{{ sale.date }} - Sale {{ money(sale.saleTotal) }} - Received {{ money(sale.saleAmount) }}</span>
                <small>Closing {{ money(sale.closingBalance) }}, SIM {{ sale.closingSim }}, short {{ money(sale.shortAmount) }}</small>
              </div>
              <div class="approval-actions">
                <input v-model.trim="approvalNotes[sale.id]" type="text" placeholder="Approval note" />
                <button type="button" class="approve" @click="reviewSale(sale.id, 'Approved')">Approve</button>
                <button type="button" class="reject" @click="reviewSale(sale.id, 'Rejected')">Reject</button>
              </div>
            </article>
          </div>
        </section>
      </section>

      <section v-else-if="activeView === 'reports'" class="view-grid">
        <section class="panel wide">
          <div class="section-head">
            <div>
              <h2>Approved Sales Report</h2>
              <p>Total sale is calculated from allocated balance minus closing balance.</p>
            </div>
            <button class="secondary-action" type="button" @click="exportCsv">Export CSV</button>
          </div>
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>FSC</th>
                  <th>Sale Total</th>
                  <th>Sale Amount</th>
                  <th>Short</th>
                  <th>Approved By</th>
                  <th>Approved At</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="sale in approvedSales" :key="sale.id">
                  <td>{{ sale.date }}</td>
                  <td>{{ getUserName(sale.fscId) }}</td>
                  <td>{{ money(sale.saleTotal) }}</td>
                  <td>{{ money(sale.saleAmount) }}</td>
                  <td>{{ money(sale.shortAmount) }}</td>
                  <td>{{ getUserName(sale.reviewedBy) }}</td>
                  <td>{{ formatDateTime(sale.reviewedAt) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
      </section>
    </main>
  </div>
</template>

<script setup>
import { computed, defineComponent, h, reactive, ref, watch } from 'vue';

const today = new Date().toISOString().slice(0, 10);
const storageKey = 'airtel-distribution-stock-v2';

const amountFields = ['autoRefill1', 'autoRefill2', 'autoRefill3', 'ecManual1', 'ecManual2'];

const seedState = {
  users: [
    { id: 'manager-1', name: 'Manager User', role: 'Manager' },
    { id: 'approver-1', name: 'Approver User', role: 'Approver' },
    { id: 'fsc-1', name: 'Salman FSC', role: 'FSC' },
    { id: 'fsc-2', name: 'Anwar FSC', role: 'FSC' }
  ],
  dailyStocks: [
    {
      id: 'ds-1',
      date: today,
      openingAmount: 25000,
      flexy: 50000,
      flexyClaim1: 5000,
      flexyClaim2: 3000,
      sim: 200
    }
  ],
  allocations: [
    {
      id: 'al-1',
      date: today,
      fscId: 'fsc-1',
      openingBalance: 10000,
      autoRefill1: 8000,
      autoRefill2: 3000,
      autoRefill3: 0,
      ecManual1: 2000,
      ecManual2: 0,
      sim: 50
    }
  ],
  sales: []
};

const saved = JSON.parse(localStorage.getItem(storageKey) || 'null');
const state = reactive(saved || seedState);
const users = state.users;

const currentUserId = ref(users[0].id);
const activeView = ref('dashboard');
const dailyStockError = ref('');
const allocationError = ref('');
const saleError = ref('');
const editingDailyStockId = ref('');
const editingAllocationId = ref('');
const editingSaleId = ref('');
const approvalNotes = reactive({});

const dailyStockForm = reactive(emptyDailyStock());
const allocationForm = reactive(emptyAllocation());
const saleForm = reactive(emptySale());

const navItems = [
  { id: 'dashboard', label: 'Dashboard', icon: 'D', roles: ['Manager', 'Approver', 'FSC'] },
  { id: 'dailyStock', label: 'Daily Stock', icon: '+', roles: ['Manager'] },
  { id: 'allocation', label: 'Allocate To FSC', icon: '>', roles: ['Manager'] },
  { id: 'fscSale', label: 'FSC Daily Sale', icon: 'S', roles: ['Manager', 'Approver', 'FSC'] },
  { id: 'approvals', label: 'Approvals', icon: '!', roles: ['Manager', 'Approver'] },
  { id: 'reports', label: 'Reports', icon: 'R', roles: ['Manager', 'Approver'] }
];

const currentUser = computed(() => users.find((user) => user.id === currentUserId.value) || users[0]);
const fscUsers = computed(() => users.filter((user) => user.role === 'FSC'));
const visibleNav = computed(() => navItems.filter((item) => item.roles.includes(currentUser.value.role)));
const currentTitle = computed(() => navItems.find((item) => item.id === activeView.value)?.label || 'Dashboard');
const sortedDailyStocks = computed(() => [...state.dailyStocks].sort((a, b) => b.date.localeCompare(a.date)));
const sortedAllocations = computed(() => [...state.allocations].sort((a, b) => b.date.localeCompare(a.date)));
const approvedSales = computed(() => state.sales.filter((sale) => sale.status === 'Approved'));
const pendingSales = computed(() => state.sales.filter((sale) => sale.status === 'Pending'));
const mainClosingAmount = computed(() => sortedDailyStocks.value[0] ? mainClosingForDate(sortedDailyStocks.value[0].date) : 0);
const mainClosingSim = computed(() => sortedDailyStocks.value[0] ? mainClosingSimForDate(sortedDailyStocks.value[0].date) : 0);
const approvedSaleAmount = computed(() => sum(approvedSales.value, 'saleTotal'));
const totalShortAmount = computed(() => fscUsers.value.reduce((total, user) => total + latestShort(user.id), 0));

const selectedAllocation = computed(() => allocationFor(saleForm.fscId, saleForm.date));
const previousShortForSaleForm = computed(() => previousShort(saleForm.fscId, saleForm.date, editingSaleId.value));
const computedSaleTotal = computed(() => {
  if (!selectedAllocation.value) return 0;
  return Math.max(0, allocationTotalBalance(selectedAllocation.value) - number(saleForm.closingBalance));
});
const computedShortAmount = computed(() =>
  Math.max(0, previousShortForSaleForm.value + computedSaleTotal.value - number(saleForm.saleAmount))
);

const projectedMainAfterAllocation = computed(() => {
  const date = allocationForm.date;
  const base = mainClosingForDate(date, editingAllocationId.value);
  return base - allocationTotalAmount(allocationForm);
});
const projectedMainSimAfterAllocation = computed(() => {
  const date = allocationForm.date;
  const base = mainClosingSimForDate(date, editingAllocationId.value);
  return base - number(allocationForm.sim);
});

const visibleSales = computed(() => {
  const rows = currentUser.value.role === 'FSC'
    ? state.sales.filter((sale) => sale.fscId === currentUser.value.id)
    : state.sales;
  return [...rows].sort((a, b) => b.date.localeCompare(a.date));
});

const fscSummary = computed(() =>
  fscUsers.value.map((user) => {
    const latestAllocation = [...state.allocations]
      .filter((allocation) => allocation.fscId === user.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const latestSale = [...approvedSales.value]
      .filter((sale) => sale.fscId === user.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];

    return {
      fscId: user.id,
      openingBalance: latestAllocation?.openingBalance || 0,
      allocatedAmount: latestAllocation ? allocationTotalAmount(latestAllocation) : 0,
      saleTotal: latestSale?.saleTotal || 0,
      closingBalance: latestSale?.closingBalance ?? allocationTotalBalance(latestAllocation || {}),
      closingSim: latestSale?.closingSim ?? latestAllocation?.sim ?? 0,
      shortAmount: latestShort(user.id)
    };
  })
);

watch(
  state,
  () => {
    localStorage.setItem(storageKey, JSON.stringify(state));
  },
  { deep: true }
);

watch(currentUserId, () => {
  if (!visibleNav.value.some((item) => item.id === activeView.value)) {
    activeView.value = 'dashboard';
  }
  if (currentUser.value.role === 'FSC') {
    saleForm.fscId = currentUser.value.id;
  }
});

watch(
  () => allocationForm.fscId,
  () => {
    if (!editingAllocationId.value) {
      allocationForm.openingBalance = lastFscClosing(allocationForm.fscId, allocationForm.date);
    }
  }
);

watch(
  () => allocationForm.date,
  () => {
    if (!editingAllocationId.value) {
      allocationForm.openingBalance = lastFscClosing(allocationForm.fscId, allocationForm.date);
    }
  }
);

function emptyDailyStock() {
  return {
    date: today,
    openingAmount: lastMainClosingBefore(today),
    flexy: 0,
    flexyClaim1: 0,
    flexyClaim2: 0,
    sim: 0
  };
}

function emptyAllocation() {
  const fscId = 'fsc-1';
  return {
    date: today,
    fscId,
    openingBalance: lastFscClosing(fscId, today),
    autoRefill1: 0,
    autoRefill2: 0,
    autoRefill3: 0,
    ecManual1: 0,
    ecManual2: 0,
    sim: 0
  };
}

function emptySale() {
  const fscId = 'fsc-1';
  return {
    date: today,
    fscId,
    closingBalance: 0,
    closingSim: 0,
    saleAmount: 0,
    remarks: ''
  };
}

function number(value) {
  return Number(value || 0);
}

function sum(rows, key) {
  return rows.reduce((total, row) => total + number(row[key]), 0);
}

function money(value) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0
  }).format(number(value));
}

function uid(prefix) {
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function getUserName(userId) {
  return users.find((user) => user.id === userId)?.name || 'Unknown';
}

function dailyStockTotal(row) {
  return number(row.openingAmount) + number(row.flexy) + number(row.flexyClaim1) + number(row.flexyClaim2);
}

function allocationTotalAmount(row) {
  return amountFields.reduce((total, field) => total + number(row[field]), 0);
}

function allocationTotalBalance(row) {
  return number(row?.openingBalance) + allocationTotalAmount(row || {});
}

function allocationFor(fscId, date) {
  return state.allocations.find((allocation) => allocation.fscId === fscId && allocation.date === date);
}

function allocationsOnDate(date, excludeId = '') {
  return state.allocations.filter((allocation) => allocation.date === date && allocation.id !== excludeId);
}

function mainClosingForDate(date, excludeAllocationId = '') {
  const stock = state.dailyStocks.find((row) => row.date === date);
  if (!stock) return 0;
  return dailyStockTotal(stock) - sum(allocationsOnDate(date, excludeAllocationId), 'autoRefill1')
    - sum(allocationsOnDate(date, excludeAllocationId), 'autoRefill2')
    - sum(allocationsOnDate(date, excludeAllocationId), 'autoRefill3')
    - sum(allocationsOnDate(date, excludeAllocationId), 'ecManual1')
    - sum(allocationsOnDate(date, excludeAllocationId), 'ecManual2');
}

function mainClosingSimForDate(date, excludeAllocationId = '') {
  const stock = state.dailyStocks.find((row) => row.date === date);
  if (!stock) return 0;
  return number(stock.sim) - sum(allocationsOnDate(date, excludeAllocationId), 'sim');
}

function lastMainClosingBefore(date) {
  const previous = [...state.dailyStocks]
    .filter((row) => row.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? mainClosingForDate(previous.date) : 0;
}

function lastFscClosing(fscId, date) {
  const previousSale = [...state.sales]
    .filter((sale) => sale.fscId === fscId && sale.date < date && sale.status === 'Approved')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (previousSale) return number(previousSale.closingBalance);

  const previousAllocation = [...state.allocations]
    .filter((allocation) => allocation.fscId === fscId && allocation.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previousAllocation ? allocationTotalBalance(previousAllocation) : 0;
}

function previousShort(fscId, date, excludeSaleId = '') {
  const previous = [...state.sales]
    .filter((sale) => sale.fscId === fscId && sale.date < date && sale.status !== 'Rejected' && sale.id !== excludeSaleId)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? number(previous.shortAmount) : 0;
}

function latestShort(fscId) {
  const previous = [...state.sales]
    .filter((sale) => sale.fscId === fscId && sale.status !== 'Rejected')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? number(previous.shortAmount) : 0;
}

function saveDailyStock() {
  dailyStockError.value = '';
  const duplicate = state.dailyStocks.find((row) => row.date === dailyStockForm.date && row.id !== editingDailyStockId.value);
  if (duplicate) {
    dailyStockError.value = 'Daily stock already exists for this date. Edit the existing record instead.';
    return;
  }

  if (editingDailyStockId.value) {
    const row = state.dailyStocks.find((item) => item.id === editingDailyStockId.value);
    Object.assign(row, { ...dailyStockForm });
  } else {
    state.dailyStocks.unshift({ id: uid('ds'), ...dailyStockForm });
  }
  resetDailyStockForm();
}

function editDailyStock(row) {
  editingDailyStockId.value = row.id;
  Object.assign(dailyStockForm, { ...row });
}

function deleteDailyStock(id) {
  if (!window.confirm('Delete this daily stock record? Related allocations for the date will remain.')) return;
  state.dailyStocks = state.dailyStocks.filter((row) => row.id !== id);
}

function resetDailyStockForm() {
  editingDailyStockId.value = '';
  dailyStockError.value = '';
  Object.assign(dailyStockForm, emptyDailyStock());
}

function validateAllocation() {
  const stock = state.dailyStocks.find((row) => row.date === allocationForm.date);
  if (!stock) return 'Add manager daily stock for this date before allocation.';
  if (projectedMainAfterAllocation.value < 0) return 'Allocation amount is greater than main stock balance.';
  if (projectedMainSimAfterAllocation.value < 0) return 'SIM allocation is greater than main SIM balance.';
  return '';
}

function saveAllocation() {
  allocationError.value = validateAllocation();
  if (allocationError.value) return;
  const msg = `Save allocation for ${getUserName(allocationForm.fscId)}?\nTotal amount: ${money(allocationTotalAmount(allocationForm))}\nSIM: ${allocationForm.sim}`;
  if (!window.confirm(msg)) return;

  if (editingAllocationId.value) {
    const row = state.allocations.find((item) => item.id === editingAllocationId.value);
    Object.assign(row, { ...allocationForm });
  } else {
    state.allocations.unshift({ id: uid('al'), ...allocationForm });
  }
  resetAllocationForm();
}

function editAllocation(row) {
  editingAllocationId.value = row.id;
  Object.assign(allocationForm, { ...row });
}

function deleteAllocation(id) {
  if (!window.confirm('Delete this FSC allocation?')) return;
  state.allocations = state.allocations.filter((row) => row.id !== id);
}

function resetAllocationForm() {
  editingAllocationId.value = '';
  allocationError.value = '';
  Object.assign(allocationForm, emptyAllocation());
}

function salePayload(status) {
  return {
    date: saleForm.date,
    fscId: currentUser.value.role === 'FSC' ? currentUser.value.id : saleForm.fscId,
    allocationId: selectedAllocation.value?.id || '',
    openingBalance: selectedAllocation.value?.openingBalance || 0,
    autoRefill1: selectedAllocation.value?.autoRefill1 || 0,
    autoRefill2: selectedAllocation.value?.autoRefill2 || 0,
    autoRefill3: selectedAllocation.value?.autoRefill3 || 0,
    ecManual1: selectedAllocation.value?.ecManual1 || 0,
    ecManual2: selectedAllocation.value?.ecManual2 || 0,
    sim: selectedAllocation.value?.sim || 0,
    closingBalance: number(saleForm.closingBalance),
    closingSim: number(saleForm.closingSim),
    previousShort: previousShortForSaleForm.value,
    saleTotal: computedSaleTotal.value,
    saleAmount: number(saleForm.saleAmount),
    shortAmount: computedShortAmount.value,
    remarks: saleForm.remarks,
    status,
    submittedBy: status === 'Pending' ? currentUser.value.id : '',
    submittedAt: status === 'Pending' ? new Date().toISOString() : '',
    reviewedBy: '',
    reviewedAt: '',
    reviewNote: ''
  };
}

function validateSale() {
  if (!selectedAllocation.value) return 'No manager allocation found for this date and FSC.';
  if (number(saleForm.closingBalance) > allocationTotalBalance(selectedAllocation.value)) {
    return 'Closing balance cannot be greater than total allocated FSC balance.';
  }
  if (number(saleForm.closingSim) > number(selectedAllocation.value.sim)) {
    return 'Closing SIM cannot be greater than allocated SIM count.';
  }
  return '';
}

function saveSaleDraft() {
  saleError.value = validateSale();
  if (saleError.value) return;
  upsertSale('Draft');
}

function submitSale() {
  saleError.value = validateSale();
  if (saleError.value) return;
  upsertSale('Pending');
}

function upsertSale(status) {
  if (editingSaleId.value) {
    const row = state.sales.find((item) => item.id === editingSaleId.value);
    Object.assign(row, salePayload(status));
  } else {
    state.sales.unshift({ id: uid('sa'), ...salePayload(status) });
  }
  resetSaleForm();
}

function editSale(row) {
  editingSaleId.value = row.id;
  Object.assign(saleForm, {
    date: row.date,
    fscId: row.fscId,
    closingBalance: row.closingBalance,
    closingSim: row.closingSim,
    saleAmount: row.saleAmount,
    remarks: row.remarks
  });
}

function deleteSale(id) {
  if (!window.confirm('Delete this draft sale report?')) return;
  state.sales = state.sales.filter((row) => row.id !== id);
}

function submitDraft(id) {
  const row = state.sales.find((item) => item.id === id);
  if (!row) return;
  row.status = 'Pending';
  row.submittedBy = currentUser.value.id;
  row.submittedAt = new Date().toISOString();
}

function resetSaleForm() {
  editingSaleId.value = '';
  saleError.value = '';
  Object.assign(saleForm, emptySale());
  if (currentUser.value.role === 'FSC') saleForm.fscId = currentUser.value.id;
}

function reviewSale(saleId, status) {
  const sale = state.sales.find((row) => row.id === saleId);
  if (!sale) return;
  sale.status = status;
  sale.reviewedBy = currentUser.value.id;
  sale.reviewedAt = new Date().toISOString();
  sale.reviewNote = approvalNotes[saleId] || '';
  approvalNotes[saleId] = '';
}

function formatDateTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value));
}

function exportCsv() {
  const header = ['Date', 'FSC', 'Sale Total', 'Sale Amount', 'Short', 'Approved By', 'Approved At'];
  const lines = approvedSales.value.map((sale) => [
    sale.date,
    getUserName(sale.fscId),
    sale.saleTotal,
    sale.saleAmount,
    sale.shortAmount,
    getUserName(sale.reviewedBy),
    formatDateTime(sale.reviewedAt)
  ]);
  const csv = [header, ...lines]
    .map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(','))
    .join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `approved-fsc-sales-${today}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}

const NumberField = defineComponent({
  name: 'NumberField',
  props: {
    modelValue: { type: [String, Number], default: '' },
    label: { type: String, required: true },
    type: { type: String, default: 'number' }
  },
  emits: ['update:modelValue'],
  setup(props, { emit }) {
    return () =>
      h('label', [
        props.label,
        h('input', {
          value: props.modelValue,
          type: props.type,
          min: props.type === 'number' ? 0 : undefined,
          required: true,
          onInput: (event) => emit('update:modelValue', event.target.value)
        })
      ]);
  }
});

const ReadOnly = defineComponent({
  name: 'ReadOnly',
  props: {
    label: { type: String, required: true },
    value: { type: [String, Number], default: '' }
  },
  setup(props) {
    return () =>
      h('div', { class: 'readonly-cell' }, [
        h('span', props.label),
        h('strong', props.value)
      ]);
  }
});
</script>
