<template>
  <section class="view-grid">
    <section v-if="!selectedSale" class="panel wide">
      <div class="section-head">
        <div>
          <h2>Pending Sale Approvals</h2>
          <p>Open a report to review all FSC submitted details before approving.</p>
        </div>
      </div>

      <div v-if="!ledger.pendingSales.value.length" class="empty-state">No pending sales to review.</div>
      <div v-else class="table-wrap">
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
              <th>Action</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="sale in ledger.pendingSales.value" :key="sale.id">
              <td>{{ sale.date }}</td>
              <td>{{ ledger.getUserName(sale.fscId) }}</td>
              <td>{{ ledger.money(sale.saleTotal) }}</td>
              <td>{{ ledger.money(sale.saleAmount) }}</td>
              <td>{{ ledger.money(sale.shortAmount) }}</td>
              <td>{{ ledger.money(sale.closingBalance) }}</td>
              <td>{{ sale.closingSim }}</td>
              <td class="row-actions">
                <button type="button" @click="selectedSale = sale">Review</button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section v-else class="panel wide">
      <div class="section-head">
        <div>
          <h2>Approval Review</h2>
          <p>Approve only after checking allocation, closing balance, sale amount, and short carry-forward.</p>
        </div>
        <button type="button" class="secondary-action" @click="selectedSale = null">Back To Pending List</button>
      </div>

      <SaleDetails :sale="selectedSale" :money="ledger.money" :get-user-name="ledger.getUserName" />

      <div class="approval-review">
        <input v-model.trim="ledger.approvalNotes[selectedSale.id]" type="text" placeholder="Approval note" />
        <button type="button" class="approve" @click="completeReview('Approved')">Approve</button>
        <button type="button" class="reject" @click="completeReview('Rejected')">Reject</button>
      </div>
    </section>
  </section>
</template>

<script setup>
import { ref } from 'vue';
import { useLedger } from '../composables/useLedger';
import SaleDetails from './shared/SaleDetails.vue';

const ledger = useLedger();
const selectedSale = ref(null);

function completeReview(status) {
  ledger.reviewSale(selectedSale.value.id, status);
  selectedSale.value = null;
}
</script>
