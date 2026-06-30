<template>
  <section class="view-grid dashboard-grid">
    <article class="metric-card">
      <span>Main closing amount</span>
      <strong>{{ ledger.money(ledger.mainClosingAmount.value) }}</strong>
      <small>After manager allocations</small>
    </article>
    <article class="metric-card">
      <span>Main closing SIM</span>
      <strong>{{ ledger.mainClosingSim.value }}</strong>
      <small>Available SIM balance</small>
    </article>
    <article class="metric-card success">
      <span>Approved sale</span>
      <strong>{{ ledger.money(ledger.approvedSaleAmount.value) }}</strong>
      <small>Only approved FSC reports</small>
    </article>
    <article class="metric-card warning">
      <span>Total short</span>
      <strong>{{ ledger.money(ledger.totalShortAmount.value) }}</strong>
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
            <tr v-for="row in ledger.fscSummary.value" :key="row.fscId">
              <td>{{ ledger.getUserName(row.fscId) }}</td>
              <td>{{ ledger.money(row.openingBalance) }}</td>
              <td>{{ ledger.money(row.allocatedAmount) }}</td>
              <td>{{ ledger.money(row.saleTotal) }}</td>
              <td>{{ ledger.money(row.closingBalance) }}</td>
              <td>{{ row.closingSim }}</td>
              <td>{{ ledger.money(row.shortAmount) }}</td>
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
