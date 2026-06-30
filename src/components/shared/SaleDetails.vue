<template>
  <section class="detail-grid">
    <ReadOnlyValue label="Date" :value="sale.date" />
    <ReadOnlyValue label="FSC" :value="getUserName(sale.fscId)" />
    <ReadOnlyValue label="Status" :value="sale.status" />
    <ReadOnlyValue label="Opening Balance" :value="money(sale.openingBalance)" />
    <ReadOnlyValue label="Opening SIM" :value="sale.openingSim || 0" />
    <ReadOnlyValue label="Auto Refill 1" :value="money(sale.autoRefill1)" />
    <ReadOnlyValue label="Auto Refill 2" :value="money(sale.autoRefill2)" />
    <ReadOnlyValue label="Auto Refill 3" :value="money(sale.autoRefill3)" />
    <ReadOnlyValue label="EC Manual 1" :value="money(sale.ecManual1)" />
    <ReadOnlyValue label="EC Manual 2" :value="money(sale.ecManual2)" />
    <ReadOnlyValue label="Allocated SIM" :value="sale.sim" />
    <ReadOnlyValue label="Closing Balance" :value="money(sale.closingBalance)" />
    <ReadOnlyValue label="Closing SIM" :value="sale.closingSim" />
    <ReadOnlyValue label="Previous Short" :value="money(sale.previousShort)" />
    <ReadOnlyValue label="Today Sale Total" :value="money(sale.saleTotal)" />
    <ReadOnlyValue label="Sale Amount Received" :value="money(sale.saleAmount)" />
    <ReadOnlyValue label="Short Carry Forward" :value="money(sale.shortAmount)" />
    <ReadOnlyValue label="Remarks" :value="sale.remarks || 'No remarks'" />
  </section>
</template>

<script setup>
import ReadOnlyValue from './ReadOnlyValue.vue';

defineProps({
  sale: { type: Object, required: true },
  money: { type: Function, required: true },
  getUserName: { type: Function, required: true }
});
</script>
