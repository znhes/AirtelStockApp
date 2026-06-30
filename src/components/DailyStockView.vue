<template>
  <section class="view-grid">
    <section v-if="mode === 'list'" class="panel wide">
      <div class="section-head">
        <div>
          <h2>Daily Stock List</h2>
          <p>Manager can add, edit, or delete one stock record per date.</p>
        </div>
        <button class="primary-action inline" type="button" @click="createStock">Create Stock</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>Opening</th>
              <th>Opening SIM</th>
              <th>Flexy</th>
              <th>Claim 1</th>
              <th>Claim 2</th>
              <th>Added SIM</th>
              <th>Total SIM</th>
              <th>Total</th>
              <th>Closing</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in ledger.sortedDailyStocks.value" :key="row.id">
              <td>{{ row.date }}</td>
              <td>{{ ledger.money(row.openingAmount) }}</td>
              <td>{{ row.openingSim }}</td>
              <td>{{ ledger.money(row.flexy) }}</td>
              <td>{{ ledger.money(row.flexyClaim1) }}</td>
              <td>{{ ledger.money(row.flexyClaim2) }}</td>
              <td>{{ row.sim }}</td>
              <td>{{ ledger.dailyStockTotalSim(row) }}</td>
              <td>{{ ledger.money(ledger.dailyStockTotal(row)) }}</td>
              <td>{{ ledger.money(ledger.mainClosingForDate(row.date)) }}</td>
              <td class="row-actions">
                <button type="button" @click="editStock(row)">Edit</button>
                <button type="button" @click="removeStock(row.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <form v-else class="panel form-panel wide" @submit.prevent="saveStock">
      <div class="section-head">
        <div>
          <h2>{{ editingId ? 'Edit Daily Stock' : 'Create Daily Stock' }}</h2>
          <p>Opening amount and opening SIM are loaded from last day closing and can be edited.</p>
        </div>
        <button type="button" class="secondary-action" @click="backToList">Back To List</button>
      </div>

      <div class="form-grid">
        <NumberField v-model="form.date" label="Date" type="date" />
        <NumberField v-model="form.openingAmount" label="Opening Amount" />
        <NumberField v-model="form.openingSim" label="Opening SIM Count" />
        <NumberField v-model="form.flexy" label="Flexy" />
        <NumberField v-model="form.flexyClaim1" label="Flexy Claim 1" />
        <NumberField v-model="form.flexyClaim2" label="Flexy Claim 2" />
        <NumberField v-model="form.sim" label="SIM Count" />
      </div>

      <div class="balance-strip">
        <span>Total today balance</span>
        <strong>{{ ledger.money(ledger.dailyStockTotal(form)) }}</strong>
        <span>Closing after allocation</span>
        <strong>{{ ledger.money(ledger.mainClosingForDate(form.date)) }}</strong>
        <span>Total SIM balance</span>
        <strong>{{ ledger.dailyStockTotalSim(form) }}</strong>
        <span>Closing SIM after allocation</span>
        <strong>{{ ledger.mainClosingSimForDate(form.date) }}</strong>
      </div>

      <p v-if="error" class="error-text">{{ error }}</p>
      <button class="primary-action" type="submit">{{ editingId ? 'Update Stock' : 'Save Stock' }}</button>
    </form>
  </section>
</template>

<script setup>
import { reactive, ref, watch } from 'vue';
import { useLedger } from '../composables/useLedger';
import NumberField from './shared/NumberField.vue';

const ledger = useLedger();
const mode = ref('list');
const editingId = ref('');
const error = ref('');
const form = reactive(ledger.emptyDailyStock());

watch(
  () => form.date,
  () => {
    if (!editingId.value) {
      form.openingAmount = ledger.lastMainClosingBefore(form.date);
      form.openingSim = ledger.lastMainClosingSimBefore(form.date);
    }
  }
);

function createStock() {
  editingId.value = '';
  error.value = '';
  Object.assign(form, ledger.emptyDailyStock());
  mode.value = 'form';
}

function editStock(row) {
  editingId.value = row.id;
  error.value = '';
  Object.assign(form, { ...row });
  mode.value = 'form';
}

function saveStock() {
  error.value = ledger.saveDailyStock(form, editingId.value);
  if (!error.value) backToList();
}

function removeStock(id) {
  if (!window.confirm('Delete this daily stock record? Related allocations for the date will remain.')) return;
  ledger.deleteDailyStock(id);
}

function backToList() {
  mode.value = 'list';
  editingId.value = '';
  error.value = '';
}
</script>
