import { computed, reactive, ref, watch } from 'vue';

const today = new Date().toISOString().slice(0, 10);
const storageKey = 'airtel-distribution-stock-v4';
const sessionKey = 'airtel-distribution-session-v1';
const amountFields = ['autoRefill1', 'autoRefill2', 'autoRefill3', 'ecManual1', 'ecManual2'];

const seedState = {
  users: [
    { id: 'admin-1', name: 'Admin User', username: 'admin', passwordHash: hashPassword('admin'), role: 'Admin' },
    { id: 'manager-1', name: 'Manager User', username: 'manager', passwordHash: hashPassword('manager'), role: 'Manager' },
    { id: 'approver-1', name: 'Approver User', username: 'approver', passwordHash: hashPassword('approver'), role: 'Approver' },
    { id: 'fsc-1', name: 'Salman FSC', username: 'salman', passwordHash: hashPassword('salman'), role: 'FSC' },
    { id: 'fsc-2', name: 'Anwar FSC', username: 'anwar', passwordHash: hashPassword('anwar'), role: 'FSC' }
  ],
  dailyStocks: [
    { id: 'ds-1', date: today, openingAmount: 25000, openingSim: 25, flexy: 50000, flexyClaim1: 5000, flexyClaim2: 3000, sim: 200 }
  ],
  allocations: [
    {
      id: 'al-1',
      date: today,
      fscId: 'fsc-1',
      openingBalance: 10000,
      openingSim: 10,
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
const savedSession = JSON.parse(sessionStorage.getItem(sessionKey) || 'null');
const currentUserId = ref(savedSession?.userId || '');
const isAuthenticated = ref(Boolean(savedSession?.userId && users.some((user) => user.id === savedSession.userId)));
const approvalNotes = reactive({});

const currentUser = computed(() => users.find((user) => user.id === currentUserId.value) || users[0]);
const fscUsers = computed(() => users.filter((user) => user.role === 'FSC'));
const sortedDailyStocks = computed(() => [...state.dailyStocks].sort((a, b) => b.date.localeCompare(a.date)));
const sortedAllocations = computed(() => [...state.allocations].sort((a, b) => b.date.localeCompare(a.date)));
const approvedSales = computed(() => state.sales.filter((sale) => sale.status === 'Approved'));
const pendingSales = computed(() => state.sales.filter((sale) => sale.status === 'Pending'));
const mainClosingAmount = computed(() => sortedDailyStocks.value[0] ? mainClosingForDate(sortedDailyStocks.value[0].date) : 0);
const mainClosingSim = computed(() => sortedDailyStocks.value[0] ? mainClosingSimForDate(sortedDailyStocks.value[0].date) : 0);
const approvedSaleAmount = computed(() => sum(approvedSales.value, 'saleTotal'));
const totalShortAmount = computed(() => fscUsers.value.reduce((total, user) => total + latestShort(user.id), 0));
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
      closingSim: latestSale?.closingSim ?? allocationTotalSim(latestAllocation || {}),
      shortAmount: latestShort(user.id)
    };
  })
);

watch(
  state,
  () => localStorage.setItem(storageKey, JSON.stringify(state)),
  { deep: true }
);

function emptyDailyStock() {
  return {
    date: today,
    openingAmount: lastMainClosingBefore(today),
    openingSim: lastMainClosingSimBefore(today),
    flexy: 0,
    flexyClaim1: 0,
    flexyClaim2: 0,
    sim: 0
  };
}

function emptyAllocation() {
  const fscId = fscUsers.value[0]?.id || '';
  return {
    date: today,
    fscId,
    openingBalance: lastFscClosing(fscId, today),
    openingSim: lastFscClosingSim(fscId, today),
    autoRefill1: 0,
    autoRefill2: 0,
    autoRefill3: 0,
    ecManual1: 0,
    ecManual2: 0,
    sim: 0
  };
}

function emptySale() {
  const fscId = currentUser.value.role === 'FSC' ? currentUser.value.id : fscUsers.value[0]?.id || '';
  return { date: today, fscId, closingBalance: 0, closingSim: 0, saleAmount: 0, remarks: '' };
}

function number(value) {
  return Number(value || 0);
}

function hashPassword(password) {
  let hash = 5381;
  const input = `airtel:${password}`;
  for (let index = 0; index < input.length; index += 1) {
    hash = (hash * 33) ^ input.charCodeAt(index);
  }
  return (hash >>> 0).toString(16);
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

function login(username, password) {
  const normalized = username.trim().toLowerCase();
  const user = users.find((item) => item.username.toLowerCase() === normalized);
  if (!user || user.passwordHash !== hashPassword(password)) {
    return 'Invalid username or password.';
  }
  currentUserId.value = user.id;
  isAuthenticated.value = true;
  sessionStorage.setItem(sessionKey, JSON.stringify({ userId: user.id }));
  return '';
}

function logout() {
  currentUserId.value = '';
  isAuthenticated.value = false;
  sessionStorage.removeItem(sessionKey);
}

function dailyStockTotal(row) {
  return number(row.openingAmount) + number(row.flexy) + number(row.flexyClaim1) + number(row.flexyClaim2);
}

function dailyStockTotalSim(row) {
  return number(row.openingSim) + number(row.sim);
}

function allocationTotalAmount(row) {
  return amountFields.reduce((total, field) => total + number(row[field]), 0);
}

function allocationTotalBalance(row) {
  return number(row?.openingBalance) + allocationTotalAmount(row || {});
}

function allocationTotalSim(row) {
  return number(row?.openingSim) + number(row?.sim);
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
  return dailyStockTotal(stock) - allocationsOnDate(date, excludeAllocationId).reduce(
    (total, allocation) => total + allocationTotalAmount(allocation),
    0
  );
}

function mainClosingSimForDate(date, excludeAllocationId = '') {
  const stock = state.dailyStocks.find((row) => row.date === date);
  if (!stock) return 0;
  return dailyStockTotalSim(stock) - sum(allocationsOnDate(date, excludeAllocationId), 'sim');
}

function lastMainClosingBefore(date) {
  const previous = [...state.dailyStocks].filter((row) => row.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? mainClosingForDate(previous.date) : 0;
}

function lastMainClosingSimBefore(date) {
  const previous = [...state.dailyStocks].filter((row) => row.date < date).sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? mainClosingSimForDate(previous.date) : 0;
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

function lastFscClosingSim(fscId, date) {
  const previousSale = [...state.sales]
    .filter((sale) => sale.fscId === fscId && sale.date < date && sale.status === 'Approved')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (previousSale) return number(previousSale.closingSim);

  const previousAllocation = [...state.allocations]
    .filter((allocation) => allocation.fscId === fscId && allocation.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previousAllocation ? allocationTotalSim(previousAllocation) : 0;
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

function saveDailyStock(form, editingId = '') {
  const duplicate = state.dailyStocks.find((row) => row.date === form.date && row.id !== editingId);
  if (duplicate) return 'Daily stock already exists for this date. Edit the existing record instead.';
  if (editingId) {
    Object.assign(state.dailyStocks.find((row) => row.id === editingId), { ...form });
  } else {
    state.dailyStocks.unshift({ id: uid('ds'), ...form });
  }
  return '';
}

function saveUser(form, editingId = '') {
  if (!form.name?.trim()) return 'User name is required.';
  if (!form.username?.trim()) return 'Username is required.';
  if (!['Admin', 'Manager', 'Approver', 'FSC'].includes(form.role)) return 'Choose a valid role.';
  const username = form.username.trim().toLowerCase();
  const duplicate = state.users.find((row) => row.username.toLowerCase() === username && row.id !== editingId);
  if (duplicate) return 'Username already exists.';
  if (editingId) {
    const user = state.users.find((row) => row.id === editingId);
    Object.assign(user, {
      name: form.name.trim(),
      username,
      role: form.role
    });
    if (form.password) user.passwordHash = hashPassword(form.password);
  } else {
    if (!form.password) return 'Password is required for new users.';
    state.users.push({
      id: uid('user'),
      name: form.name.trim(),
      username,
      passwordHash: hashPassword(form.password),
      role: form.role
    });
  }
  return '';
}

function deleteUser(id) {
  if (id === currentUserId.value) return 'You cannot delete the signed-in user.';
  const used = state.allocations.some((row) => row.fscId === id) || state.sales.some((row) => row.fscId === id);
  if (used) return 'This user has allocation or sale records and cannot be deleted.';
  const index = state.users.findIndex((row) => row.id === id);
  if (index >= 0) state.users.splice(index, 1);
  if (currentUserId.value === id) currentUserId.value = state.users[0]?.id || '';
  return '';
}

function deleteDailyStock(id) {
  state.dailyStocks = state.dailyStocks.filter((row) => row.id !== id);
}

function saveAllocation(form, editingId = '') {
  const stock = state.dailyStocks.find((row) => row.date === form.date);
  const projectedAmount = mainClosingForDate(form.date, editingId) - allocationTotalAmount(form);
  const projectedSim = mainClosingSimForDate(form.date, editingId) - number(form.sim);
  if (!stock) return 'Add manager daily stock for this date before allocation.';
  if (projectedAmount < 0) return 'Allocation amount is greater than main stock balance.';
  if (projectedSim < 0) return 'SIM allocation is greater than main SIM balance.';
  if (editingId) {
    Object.assign(state.allocations.find((row) => row.id === editingId), { ...form });
  } else {
    state.allocations.unshift({ id: uid('al'), ...form });
  }
  return '';
}

function deleteAllocation(id) {
  state.allocations = state.allocations.filter((row) => row.id !== id);
}

function buildSalePayload(form, status, editingId = '') {
  const allocation = allocationFor(form.fscId, form.date);
  const saleTotal = allocation ? Math.max(0, allocationTotalBalance(allocation) - number(form.closingBalance)) : 0;
  const previousShortAmount = previousShort(form.fscId, form.date, editingId);
  return {
    date: form.date,
    fscId: form.fscId,
    allocationId: allocation?.id || '',
    openingBalance: allocation?.openingBalance || 0,
    autoRefill1: allocation?.autoRefill1 || 0,
    autoRefill2: allocation?.autoRefill2 || 0,
    autoRefill3: allocation?.autoRefill3 || 0,
    ecManual1: allocation?.ecManual1 || 0,
    ecManual2: allocation?.ecManual2 || 0,
    sim: allocation?.sim || 0,
    openingSim: allocation?.openingSim || 0,
    closingBalance: number(form.closingBalance),
    closingSim: number(form.closingSim),
    previousShort: previousShortAmount,
    saleTotal,
    saleAmount: number(form.saleAmount),
    shortAmount: Math.max(0, previousShortAmount + saleTotal - number(form.saleAmount)),
    remarks: form.remarks,
    status,
    submittedBy: status === 'Pending' ? currentUser.value.id : '',
    submittedAt: status === 'Pending' ? new Date().toISOString() : '',
    reviewedBy: '',
    reviewedAt: '',
    reviewNote: ''
  };
}

function validateSale(form) {
  const allocation = allocationFor(form.fscId, form.date);
  if (!allocation) return 'No manager allocation found for this date and FSC.';
  if (number(form.closingBalance) > allocationTotalBalance(allocation)) {
    return 'Closing balance cannot be greater than total allocated FSC balance.';
  }
  if (number(form.closingSim) > allocationTotalSim(allocation)) return 'Closing SIM cannot be greater than total FSC SIM balance.';
  return '';
}

function saveSale(form, status, editingId = '') {
  const error = validateSale(form);
  if (error) return error;
  if (editingId) {
    Object.assign(state.sales.find((row) => row.id === editingId), buildSalePayload(form, status, editingId));
  } else {
    state.sales.unshift({ id: uid('sa'), ...buildSalePayload(form, status) });
  }
  return '';
}

function deleteSale(id) {
  state.sales = state.sales.filter((row) => row.id !== id);
}

function submitDraft(id) {
  const row = state.sales.find((sale) => sale.id === id);
  if (!row) return;
  row.status = 'Pending';
  row.submittedBy = currentUser.value.id;
  row.submittedAt = new Date().toISOString();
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
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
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

export function useLedger() {
  return {
    today,
    state,
    users,
    currentUserId,
    isAuthenticated,
    currentUser,
    fscUsers,
    approvalNotes,
    sortedDailyStocks,
    sortedAllocations,
    approvedSales,
    pendingSales,
    mainClosingAmount,
    mainClosingSim,
    approvedSaleAmount,
    totalShortAmount,
    fscSummary,
    emptyDailyStock,
    emptyAllocation,
    emptySale,
    number,
    money,
    getUserName,
    login,
    logout,
    dailyStockTotal,
    dailyStockTotalSim,
    allocationTotalAmount,
    allocationTotalBalance,
    allocationTotalSim,
    allocationFor,
    mainClosingForDate,
    mainClosingSimForDate,
    lastMainClosingBefore,
    lastMainClosingSimBefore,
    lastFscClosing,
    lastFscClosingSim,
    previousShort,
    saveDailyStock,
    deleteDailyStock,
    saveAllocation,
    deleteAllocation,
    buildSalePayload,
    saveSale,
    deleteSale,
    submitDraft,
    reviewSale,
    saveUser,
    deleteUser,
    formatDateTime,
    exportCsv
  };
}
