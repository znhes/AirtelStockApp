<template>
  <section class="view-grid">
    <section v-if="mode === 'list'" class="panel wide">
      <div class="section-head">
        <div>
          <h2>Allocation List</h2>
          <p>Manager can add, edit, and delete FSC stock allocations.</p>
        </div>
        <button class="primary-action inline" type="button" @click="createAllocation">Create Allocation</button>
      </div>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th>Date</th>
              <th>FSC Name</th>
              <th>Opening</th>
              <th>Opening SIM</th>
              <th>Total Amount</th>
              <th>Added SIM</th>
              <th>Total SIM</th>
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="row in ledger.sortedAllocations.value" :key="row.id">
              <td>{{ row.date }}</td>
              <td>{{ ledger.getUserName(row.fscId) }}</td>
              <td>{{ ledger.money(row.openingBalance) }}</td>
              <td>{{ row.openingSim }}</td>
              <td>{{ ledger.money(ledger.allocationTotalAmount(row)) }}</td>
              <td>{{ row.sim }}</td>
              <td>{{ ledger.allocationTotalSim(row) }}</td>
              <td class="row-actions">
                <button type="button" @click="editAllocation(row)">Edit</button>
                <button type="button" @click="removeAllocation(row.id)">Delete</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <form v-else class="panel form-panel wide" @submit.prevent="saveAllocation">
      <div class="section-head">
        <div>
          <h2>{{ editingId ? 'Edit Allocation' : 'Create Allocation' }}</h2>
          <p>Opening amount and opening SIM load from that FSC's last approved closing.</p>
        </div>
        <button type="button" class="secondary-action" @click="backToList">Back To List</button>
      </div>

      <div class="form-grid">
        <NumberField v-model="form.date" label="Date" type="date" />
        <label>
          FSC
          <select v-model="form.fscId" required @change="refreshOpening">
            <option v-for="user in ledger.fscUsers.value" :key="user.id" :value="user.id">{{ user.name }}</option>
          </select>
        </label>
        <NumberField v-model="form.openingBalance" label="Opening Balance" />
        <NumberField v-model="form.openingSim" label="Opening SIM Count" />
        <NumberField v-model="form.autoRefill1" label="Auto Refill Amount 1" />
        <NumberField v-model="form.autoRefill2" label="Auto Refill Amount 2" />
        <NumberField v-model="form.autoRefill3" label="Auto Refill Amount 3" />
        <NumberField v-model="form.ecManual1" label="EC Manual 1" />
        <NumberField v-model="form.ecManual2" label="EC Manual 2" />
        <NumberField v-model="form.sim" label="SIM Count" />
      </div>

      <div class="balance-strip">
        <span>Total FSC balance</span>
        <strong>{{ ledger.money(ledger.allocationTotalBalance(form)) }}</strong>
        <span>Total FSC SIM balance</span>
        <strong>{{ ledger.allocationTotalSim(form) }}</strong>
        <span>Main amount after save</span>
        <strong>{{ ledger.money(projectedMainAmount) }}</strong>
        <span>Main SIM after save</span>
        <strong>{{ projectedMainSim }}</strong>
      </div>

      <p v-if="error" class="error-text">{{ error }}</p>
      <button class="primary-action" type="submit">{{ editingId ? 'Update Allocation' : 'Save Allocation' }}</button>
    </form>
  </section>
</template>

<script setup>
import { computed, reactive, ref, watch } from 'vue';
import { useLedger } from '../composables/useLedger';
import NumberField from './shared/NumberField.vue';

const ledger = useLedger();
const mode = ref('list');
const editingId = ref('');
const error = ref('');
const form = reactive(ledger.emptyAllocation());

const projectedMainAmount = computed(() => ledger.mainClosingForDate(form.date, editingId.value) - ledger.allocationTotalAmount(form));
const projectedMainSim = computed(() => ledger.mainClosingSimForDate(form.date, editingId.value) - ledger.number(form.sim));

watch(
  () => form.date,
  () => refreshOpening()
);

function createAllocation() {
  editingId.value = '';
  error.value = '';
  Object.assign(form, ledger.emptyAllocation());
  mode.value = 'form';
}

function editAllocation(row) {
  editingId.value = row.id;
  error.value = '';
  Object.assign(form, { ...row });
  mode.value = 'form';
}

function refreshOpening() {
  if (!editingId.value) {
    form.openingBalance = ledger.lastFscClosing(form.fscId, form.date);
    form.openingSim = ledger.lastFscClosingSim(form.fscId, form.date);
  }
}

function saveAllocation() {
  const msg = `Save allocation for ${ledger.getUserName(form.fscId)}?\nTotal amount: ${ledger.money(ledger.allocationTotalAmount(form))}\nSIM: ${form.sim}`;
  if (!window.confirm(msg)) return;
  error.value = ledger.saveAllocation(form, editingId.value);
  if (!error.value) backToList();
}

function removeAllocation(id) {
  if (!window.confirm('Delete this FSC allocation?')) return;
  ledger.deleteAllocation(id);
}

function backToList() {
  mode.value = 'list';
  editingId.value = '';
  error.value = '';
}
</script>
