import { computed, reactive, ref } from 'vue';
import { supabase } from '../lib/supabase.js';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const today = new Date().toISOString().slice(0, 10);
const amountFields = ['autoRefill1', 'autoRefill2', 'autoRefill3', 'ecManual1', 'ecManual2'];

// ---------------------------------------------------------------------------
// snake_case ↔ camelCase mapping utilities
// ---------------------------------------------------------------------------
export function toCamel(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/_([a-z])/g, (_, c) => c.toUpperCase()),
      v
    ])
  );
}

export function toSnake(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      v
    ])
  );
}

// profiles row: display_name → name (special case)
export function profileToCamel(row) {
  const { display_name, ...rest } = row;
  return { ...toCamel(rest), name: display_name };
}

// ---------------------------------------------------------------------------
// Module-level reactive state (singleton)
// ---------------------------------------------------------------------------
const state = reactive({ users: [], dailyStocks: [], allocations: [], sales: [] });

// currentUser is set by App.vue after login so mutations can record created_by
const currentUser = ref(null);

// Loading / error state
const isLoading = ref(false);
const error = ref('');

// Used by ApprovalsView
const approvalNotes = reactive({});

// ---------------------------------------------------------------------------
// Computed values (unchanged signatures)
// ---------------------------------------------------------------------------
const fscUsers = computed(() => state.users.filter((u) => u.role === 'FSC'));
const sortedDailyStocks = computed(() => [...state.dailyStocks].sort((a, b) => b.date.localeCompare(a.date)));
const sortedAllocations = computed(() => [...state.allocations].sort((a, b) => b.date.localeCompare(a.date)));
const approvedSales = computed(() => state.sales.filter((s) => s.status === 'Approved'));
const pendingSales = computed(() => state.sales.filter((s) => s.status === 'Pending'));
const mainClosingAmount = computed(() =>
  sortedDailyStocks.value[0] ? mainClosingForDate(sortedDailyStocks.value[0].date) : 0
);
const mainClosingSim = computed(() =>
  sortedDailyStocks.value[0] ? mainClosingSimForDate(sortedDailyStocks.value[0].date) : 0
);
const approvedSaleAmount = computed(() => sum(approvedSales.value, 'saleTotal'));
const totalShortAmount = computed(() =>
  fscUsers.value.reduce((total, user) => total + latestShort(user.id), 0)
);
const fscSummary = computed(() =>
  fscUsers.value.map((user) => {
    const latestAllocation = [...state.allocations]
      .filter((a) => a.fscId === user.id)
      .sort((a, b) => b.date.localeCompare(a.date))[0];
    const latestSale = [...approvedSales.value]
      .filter((s) => s.fscId === user.id)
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

// ---------------------------------------------------------------------------
// Pure helper functions (unchanged)
// ---------------------------------------------------------------------------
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

function getUserName(userId) {
  return state.users.find((u) => u.id === userId)?.name || 'Unknown';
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
  return state.allocations.find((a) => a.fscId === fscId && a.date === date);
}

function allocationsOnDate(date, excludeId = '') {
  return state.allocations.filter((a) => a.date === date && a.id !== excludeId);
}

function mainClosingForDate(date, excludeAllocationId = '') {
  const stock = state.dailyStocks.find((row) => row.date === date);
  if (!stock) return 0;
  return (
    dailyStockTotal(stock) -
    allocationsOnDate(date, excludeAllocationId).reduce(
      (total, allocation) => total + allocationTotalAmount(allocation),
      0
    )
  );
}

function mainClosingSimForDate(date, excludeAllocationId = '') {
  const stock = state.dailyStocks.find((row) => row.date === date);
  if (!stock) return 0;
  return (
    dailyStockTotalSim(stock) - sum(allocationsOnDate(date, excludeAllocationId), 'sim')
  );
}

function lastMainClosingBefore(date) {
  const previous = [...state.dailyStocks]
    .filter((row) => row.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? mainClosingForDate(previous.date) : 0;
}

function lastMainClosingSimBefore(date) {
  const previous = [...state.dailyStocks]
    .filter((row) => row.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? mainClosingSimForDate(previous.date) : 0;
}

function lastFscClosing(fscId, date) {
  const previousSale = [...state.sales]
    .filter((s) => s.fscId === fscId && s.date < date && s.status === 'Approved')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (previousSale) return number(previousSale.closingBalance);

  const previousAllocation = [...state.allocations]
    .filter((a) => a.fscId === fscId && a.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previousAllocation ? allocationTotalBalance(previousAllocation) : 0;
}

function lastFscClosingSim(fscId, date) {
  const previousSale = [...state.sales]
    .filter((s) => s.fscId === fscId && s.date < date && s.status === 'Approved')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  if (previousSale) return number(previousSale.closingSim);

  const previousAllocation = [...state.allocations]
    .filter((a) => a.fscId === fscId && a.date < date)
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previousAllocation ? allocationTotalSim(previousAllocation) : 0;
}

function previousShort(fscId, date, excludeSaleId = '') {
  const previous = [...state.sales]
    .filter(
      (s) => s.fscId === fscId && s.date < date && s.status !== 'Rejected' && s.id !== excludeSaleId
    )
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? number(previous.shortAmount) : 0;
}

function latestShort(fscId) {
  const previous = [...state.sales]
    .filter((s) => s.fscId === fscId && s.status !== 'Rejected')
    .sort((a, b) => b.date.localeCompare(a.date))[0];
  return previous ? number(previous.shortAmount) : 0;
}

function buildSalePayload(form, status, editingId = '') {
  const allocation = allocationFor(form.fscId, form.date);
  const saleTotal = allocation
    ? Math.max(0, allocationTotalBalance(allocation) - number(form.closingBalance))
    : 0;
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
    submittedBy: status === 'Pending' ? currentUser.value?.id || '' : '',
    submittedAt: status === 'Pending' ? new Date().toISOString() : '',
    reviewedBy: '',
    reviewedAt: '',
    reviewNote: ''
  };
}

export function validateSale(form) {
  const allocation = allocationFor(form.fscId, form.date);
  if (!allocation) return 'No manager allocation found for this date and FSC.';
  if (number(form.closingBalance) > allocationTotalBalance(allocation)) {
    return 'Closing balance cannot be greater than total allocated FSC balance.';
  }
  if (number(form.closingSim) > allocationTotalSim(allocation)) {
    return 'Closing SIM cannot be greater than total FSC SIM balance.';
  }
  return '';
}

function formatDateTime(value) {
  if (!value) return '';
  return new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short' }).format(
    new Date(value)
  );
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

// ---------------------------------------------------------------------------
// Empty factory functions (unchanged)
// ---------------------------------------------------------------------------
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
  const fscId =
    currentUser.value?.role === 'FSC'
      ? currentUser.value.id
      : fscUsers.value[0]?.id || '';
  return { date: today, fscId, closingBalance: 0, closingSim: 0, saleAmount: 0, remarks: '' };
}

// ---------------------------------------------------------------------------
// Refresh helpers — re-fetch each table from Supabase and replace local state
// ---------------------------------------------------------------------------
async function refreshUsers() {
  const { data, error: err } = await supabase.from('profiles').select('*');
  if (err) throw err;
  state.users = (data || []).map(profileToCamel);
}

async function refreshDailyStocks() {
  const { data, error: err } = await supabase.from('daily_stocks').select('*');
  if (err) throw err;
  state.dailyStocks = (data || []).map(toCamel);
}

async function refreshAllocations() {
  const { data, error: err } = await supabase.from('allocations').select('*');
  if (err) throw err;
  state.allocations = (data || []).map(toCamel);
}

async function refreshSales() {
  const { data, error: err } = await supabase.from('sales').select('*');
  if (err) throw err;
  state.sales = (data || []).map(toCamel);
}

// ---------------------------------------------------------------------------
// Task 3.2 — fetchAll: populate all state from Supabase on login
// ---------------------------------------------------------------------------
export async function fetchAll() {
  isLoading.value = true;
  error.value = '';
  try {
    const [usersRes, stocksRes, allocationsRes, salesRes] = await Promise.all([
      supabase.from('profiles').select('*'),
      supabase.from('daily_stocks').select('*'),
      supabase.from('allocations').select('*'),
      supabase.from('sales').select('*')
    ]);
    if (usersRes.error) throw usersRes.error;
    if (stocksRes.error) throw stocksRes.error;
    if (allocationsRes.error) throw allocationsRes.error;
    if (salesRes.error) throw salesRes.error;

    state.users = (usersRes.data || []).map(profileToCamel);
    state.dailyStocks = (stocksRes.data || []).map(toCamel);
    state.allocations = (allocationsRes.data || []).map(toCamel);
    state.sales = (salesRes.data || []).map(toCamel);
  } catch (err) {
    error.value = err.message;
  } finally {
    isLoading.value = false;
  }
}

// ---------------------------------------------------------------------------
// Task 3.3 — saveDailyStock (async)
// ---------------------------------------------------------------------------
async function saveDailyStock(form, editingId = '') {
  const duplicate = state.dailyStocks.find((row) => row.date === form.date && row.id !== editingId);
  if (duplicate) return 'Daily stock already exists for this date. Edit the existing record instead.';

  isLoading.value = true;
  error.value = '';
  try {
    const row = toSnake({ ...form });
    if (editingId) {
      row.id = editingId;
    } else {
      row.created_by = currentUser.value?.id || null;
    }
    const { error: err } = await supabase
      .from('daily_stocks')
      .upsert(row)
      .select()
      .single();
    if (err) throw err;
    await refreshDailyStocks();
    return '';
  } catch (err) {
    error.value = err.message;
    return err.message;
  } finally {
    isLoading.value = false;
  }
}

// ---------------------------------------------------------------------------
// Task 3.4 — saveAllocation (async)
// ---------------------------------------------------------------------------
async function saveAllocation(form, editingId = '') {
  const stock = state.dailyStocks.find((row) => row.date === form.date);
  const projectedAmount = mainClosingForDate(form.date, editingId) - allocationTotalAmount(form);
  const projectedSim = mainClosingSimForDate(form.date, editingId) - number(form.sim);
  if (!stock) return 'Add manager daily stock for this date before allocation.';
  if (projectedAmount < 0) return 'Allocation amount is greater than main stock balance.';
  if (projectedSim < 0) return 'SIM allocation is greater than main SIM balance.';

  isLoading.value = true;
  error.value = '';
  try {
    const row = toSnake({ ...form });
    if (editingId) {
      row.id = editingId;
    } else {
      row.created_by = currentUser.value?.id || null;
    }
    const { error: err } = await supabase
      .from('allocations')
      .upsert(row)
      .select()
      .single();
    if (err) throw err;
    await refreshAllocations();
    return '';
  } catch (err) {
    error.value = err.message;
    return err.message;
  } finally {
    isLoading.value = false;
  }
}

// ---------------------------------------------------------------------------
// Task 3.5 — saveSale, submitDraft, reviewSale (async)
// ---------------------------------------------------------------------------
async function saveSale(form, status, editingId = '') {
  const validationError = validateSale(form);
  if (validationError) return validationError;

  isLoading.value = true;
  error.value = '';
  try {
    const payload = buildSalePayload(form, status, editingId);
    const row = toSnake(payload);
    if (editingId) {
      row.id = editingId;
    } else {
      row.created_by = currentUser.value?.id || null;
    }
    const { error: err } = await supabase
      .from('sales')
      .upsert(row)
      .select()
      .single();
    if (err) throw err;
    await refreshSales();
    return '';
  } catch (err) {
    error.value = err.message;
    return err.message;
  } finally {
    isLoading.value = false;
  }
}

async function submitDraft(id) {
  const row = state.sales.find((s) => s.id === id);
  if (!row) return;

  isLoading.value = true;
  error.value = '';
  try {
    const { error: err } = await supabase
      .from('sales')
      .update({
        status: 'Pending',
        submitted_by: currentUser.value?.id || null,
        submitted_at: new Date().toISOString()
      })
      .eq('id', id);
    if (err) throw err;
    await refreshSales();
  } catch (err) {
    error.value = err.message;
  } finally {
    isLoading.value = false;
  }
}

async function reviewSale(saleId, status) {
  const sale = state.sales.find((s) => s.id === saleId);
  if (!sale) return;

  isLoading.value = true;
  error.value = '';
  try {
    const { error: err } = await supabase
      .from('sales')
      .update({
        status,
        reviewed_by: currentUser.value?.id || null,
        reviewed_at: new Date().toISOString(),
        review_note: approvalNotes[saleId] || ''
      })
      .eq('id', saleId);
    if (err) throw err;
    approvalNotes[saleId] = '';
    await refreshSales();
  } catch (err) {
    error.value = err.message;
  } finally {
    isLoading.value = false;
  }
}

// ---------------------------------------------------------------------------
// Task 3.6 — deleteDailyStock, deleteAllocation, deleteSale (async)
// ---------------------------------------------------------------------------
async function deleteDailyStock(id) {
  isLoading.value = true;
  error.value = '';
  try {
    const { error: err } = await supabase.from('daily_stocks').delete().eq('id', id);
    if (err) throw err;
    state.dailyStocks = state.dailyStocks.filter((row) => row.id !== id);
  } catch (err) {
    error.value = err.message;
  } finally {
    isLoading.value = false;
  }
}

async function deleteAllocation(id) {
  isLoading.value = true;
  error.value = '';
  try {
    const { error: err } = await supabase.from('allocations').delete().eq('id', id);
    if (err) throw err;
    state.allocations = state.allocations.filter((row) => row.id !== id);
  } catch (err) {
    error.value = err.message;
  } finally {
    isLoading.value = false;
  }
}

async function deleteSale(id) {
  isLoading.value = true;
  error.value = '';
  try {
    const { error: err } = await supabase.from('sales').delete().eq('id', id);
    if (err) throw err;
    state.sales = state.sales.filter((row) => row.id !== id);
  } catch (err) {
    error.value = err.message;
  } finally {
    isLoading.value = false;
  }
}

// ---------------------------------------------------------------------------
// Task 3.7 — saveUser and deleteUser via Netlify function
// ---------------------------------------------------------------------------
async function saveUser(form, editingId = '') {
  if (!form.name?.trim()) return 'User name is required.';
  if (!form.email?.trim()) return 'Email is required.';
  if (!['Admin', 'Manager', 'Approver', 'FSC'].includes(form.role)) return 'Choose a valid role.';

  isLoading.value = true;
  error.value = '';
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;

    let body;
    if (editingId) {
      body = JSON.stringify({
        action: 'update',
        payload: { id: editingId, displayName: form.name.trim(), role: form.role }
      });
    } else {
      if (!form.password) {
        isLoading.value = false;
        return 'Password is required for new users.';
      }
      body = JSON.stringify({
        action: 'create',
        payload: {
          email: form.email.trim(),
          password: form.password,
          displayName: form.name.trim(),
          role: form.role
        }
      });
    }

    const response = await fetch('/.netlify/functions/admin-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body
    });

    const result = await response.json();
    if (!response.ok) {
      const msg = result.error || 'Failed to save user.';
      error.value = msg;
      return msg;
    }

    await refreshUsers();
    return '';
  } catch (err) {
    error.value = err.message;
    return err.message;
  } finally {
    isLoading.value = false;
  }
}

async function deleteUser(id) {
  const used =
    state.allocations.some((row) => row.fscId === id) ||
    state.sales.some((row) => row.fscId === id);
  if (used) return 'This user has allocation or sale records and cannot be deleted.';

  isLoading.value = true;
  error.value = '';
  try {
    const { data: { session } } = await supabase.auth.getSession();
    const token = session?.access_token;

    const response = await fetch('/.netlify/functions/admin-user', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ action: 'delete', payload: { id } })
    });

    const result = await response.json();
    if (!response.ok) {
      const msg = result.error || 'Failed to delete user.';
      error.value = msg;
      return msg;
    }

    state.users = state.users.filter((row) => row.id !== id);
    return '';
  } catch (err) {
    error.value = err.message;
    return err.message;
  } finally {
    isLoading.value = false;
  }
}

// ---------------------------------------------------------------------------
// Setter for currentUser — called by App.vue after login
// ---------------------------------------------------------------------------
function setCurrentUser(user) {
  currentUser.value = user;
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------
export function useLedger() {
  return {
    today,
    state,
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
    isLoading,
    error,
    fetchAll,
    setCurrentUser,
    emptyDailyStock,
    emptyAllocation,
    emptySale,
    number,
    money,
    getUserName,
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
    validateSale,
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
