<template>
  <section class="view-grid">
    <section v-if="mode === 'list'" class="panel wide">
      <div class="section-head">
        <div>
          <h2>{{ ledger.currentUser.value.role === 'FSC' ? 'My Sale Reports' : 'FSC Sale Reports' }}</h2>
          <p>Drafts can be edited or deleted before submission.</p>
        </div>
        <button class="primary-action inline" type="button" @click="createSale">Create Sale Report</button>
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
              <td>{{ ledger.getUserName(row.fscId) }}</td>
              <td>{{ ledger.money(row.saleTotal) }}</td>
              <td>{{ ledger.money(row.saleAmount) }}</td>
              <td>{{ ledger.money(row.shortAmount) }}</td>
              <td>{{ ledger.money(row.closingBalance) }}</td>
              <td>{{ row.closingSim }}</td>
              <td><span class="status-pill" :class="row.status.toLowerCase()">{{ row.status }}</span></td>
              <td class="row-actions">
                <button type="button" @click="viewSale(row)">View</button>
                <button v-if="row.status === 'Draft'" type="button" @click="editSale(row)">Edit</button>
                <button v-if="row.status === 'Draft'" type="button" @click="removeSale(row.id)">Delete</button>
                <button v-if="row.status === 'Draft'" type="button" @click="ledger.submitDraft(row.id)">Submit</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else-if="mode === 'detail'" class="panel wide">
      <div class="section-head">
        <div>
          <h2>Sale Report Details</h2>
          <p>Submitted allocation, closing, sale, and short amount details.</p>
        </div>
        <button type="button" class="secondary-action" @click="backToList">Back To List</button>
      </div>
      <SaleDetails :sale="selectedSale" :money="ledger.money" :get-user-name="ledger.getUserName" />
    </section>

    <form v-else class="panel form-panel wide" @submit.prevent="saveDraft">
      <div class="section-head">
        <div>
          <h2>{{ editingId ? 'Edit FSC Sale' : 'Create FSC Sale' }}</h2>
          <p>Manager allocation is read-only. FSC enters closing balance and received sale amount.</p>
        </div>
        <button type="button" class="secondary-action" @click="backToList">Back To List</button>
      </div>

      <div class="form-grid">
        <NumberField v-model="form.date" label="Date" type="date" />
        <label>
          FSC
          <select v-model="form.fscId" :disabled="ledger.currentUser.value.role === 'FSC'" required>
            <option v-for="user in ledger.fscUsers.value" :key="user.id" :value="user.id">{{ user.name }}</option>
          </select>
        </label>
      </div>

      <div v-if="selectedAllocation" class="readonly-grid">
        <ReadOnlyValue label="Opening Balance" :value="ledger.money(selectedAllocation.openingBalance)" />
        <ReadOnlyValue label="Opening SIM" :value="selectedAllocation.openingSim || 0" />
        <ReadOnlyValue label="Auto Refill 1" :value="ledger.money(selectedAllocation.autoRefill1)" />
        <ReadOnlyValue label="Auto Refill 2" :value="ledger.money(selectedAllocation.autoRefill2)" />
        <ReadOnlyValue label="Auto Refill 3" :value="ledger.money(selectedAllocation.autoRefill3)" />
        <ReadOnlyValue label="EC Manual 1" :value="ledger.money(selectedAllocation.ecManual1)" />
        <ReadOnlyValue label="EC Manual 2" :value="ledger.money(selectedAllocation.ecManual2)" />
        <ReadOnlyValue label="SIM Count" :value="selectedAllocation.sim" />
        <ReadOnlyValue label="Total SIM Balance" :value="ledger.allocationTotalSim(selectedAllocation)" />
        <ReadOnlyValue label="Previous Short" :value="ledger.money(previousShort)" />
      </div>
      <div v-else class="empty-state">No manager allocation found for this date and FSC.</div>

      <div class="form-grid sale-entry-grid">
        <NumberField v-model="form.closingBalance" label="Closing Balance" />
        <NumberField v-model="form.closingSim" label="Closing SIM Count" />
        <ReadOnlyValue label="Today Sale Total" :value="ledger.money(saleTotal)" />
        <NumberField v-model="form.saleAmount" label="Sale Amount Received" />
        <ReadOnlyValue label="Short Carry Forward" :value="ledger.money(shortAmount)" />
        <label class="span-2">
          Remarks
          <textarea v-model.trim="form.remarks" rows="3"></textarea>
        </label>
      </div>

      <p v-if="error" class="error-text">{{ error }}</p>
      <div class="button-row">
        <button class="secondary-action" type="submit">Save Draft</button>
        <button class="primary-action inline" type="button" @click="submitSale">Submit</button>
      </div>
    </form>
  </section>
</template>

<script setup>
import { computed, reactive, ref } from 'vue';
import { useLedger } from '../composables/useLedger';
import NumberField from './shared/NumberField.vue';
import ReadOnlyValue from './shared/ReadOnlyValue.vue';
import SaleDetails from './shared/SaleDetails.vue';

const ledger = useLedger();
const mode = ref('list');
const editingId = ref('');
const error = ref('');
const selectedSale = ref(null);
const form = reactive(ledger.emptySale());

const visibleSales = computed(() => {
  const rows = ledger.currentUser.value.role === 'FSC'
    ? ledger.state.sales.filter((sale) => sale.fscId === ledger.currentUser.value.id)
    : ledger.state.sales;
  return [...rows].sort((a, b) => b.date.localeCompare(a.date));
});
const selectedAllocation = computed(() => ledger.allocationFor(form.fscId, form.date));
const previousShort = computed(() => ledger.previousShort(form.fscId, form.date, editingId.value));
const saleTotal = computed(() => {
  if (!selectedAllocation.value) return 0;
  return Math.max(0, ledger.allocationTotalBalance(selectedAllocation.value) - ledger.number(form.closingBalance));
});
const shortAmount = computed(() => Math.max(0, previousShort.value + saleTotal.value - ledger.number(form.saleAmount)));

function createSale() {
  editingId.value = '';
  error.value = '';
  Object.assign(form, ledger.emptySale());
  mode.value = 'form';
}

function editSale(row) {
  editingId.value = row.id;
  error.value = '';
  Object.assign(form, {
    date: row.date,
    fscId: row.fscId,
    closingBalance: row.closingBalance,
    closingSim: row.closingSim,
    saleAmount: row.saleAmount,
    remarks: row.remarks
  });
  mode.value = 'form';
}

function viewSale(row) {
  selectedSale.value = row;
  mode.value = 'detail';
}

function saveDraft() {
  error.value = ledger.saveSale(form, 'Draft', editingId.value);
  if (!error.value) backToList();
}

function submitSale() {
  error.value = ledger.saveSale(form, 'Pending', editingId.value);
  if (!error.value) backToList();
}

function removeSale(id) {
  if (!window.confirm('Delete this draft sale report?')) return;
  ledger.deleteSale(id);
}

function backToList() {
  mode.value = 'list';
  editingId.value = '';
  error.value = '';
}
</script>
