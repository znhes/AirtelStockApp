<template>
  <section class="view-grid">
    <section class="panel wide">
      <div class="section-head">
        <div>
          <h2>Approved Sales Report</h2>
          <p>Total sale is calculated from allocated balance minus closing balance.</p>
        </div>
        <button class="secondary-action" type="button" @click="ledger.exportCsv">Export CSV</button>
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
            <tr v-for="sale in ledger.approvedSales.value" :key="sale.id">
              <td>{{ sale.date }}</td>
              <td>{{ ledger.getUserName(sale.fscId) }}</td>
              <td>{{ ledger.money(sale.saleTotal) }}</td>
              <td>{{ ledger.money(sale.saleAmount) }}</td>
              <td>{{ ledger.money(sale.shortAmount) }}</td>
              <td>{{ ledger.getUserName(sale.reviewedBy) }}</td>
              <td>{{ ledger.formatDateTime(sale.reviewedAt) }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>
  </section>
</template>

<script setup>
import { useLedger } from '../composables/useLedger';

const ledger = useLedger();
</script>
