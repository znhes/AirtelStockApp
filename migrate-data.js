/**
 * migrate-data.js — One-time localStorage → Supabase migration script
 *
 * Usage:
 *   node migrate-data.js <path-to-export.json>
 *
 * The export JSON must be the raw object from localStorage key
 * 'airtel-distribution-stock-v4'. Obtain it from the browser console:
 *
 *   JSON.stringify(JSON.parse(localStorage.getItem('airtel-distribution-stock-v4')), null, 2)
 *
 * Requires .env at the project root with:
 *   SUPABASE_URL=https://your-project-ref.supabase.co
 *   SUPABASE_SERVICE_ROLE_KEY=your-service-role-key
 */

import { createClient } from '@supabase/supabase-js';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import dotenv from 'dotenv';

dotenv.config();

const { SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY } = process.env;

if (!SUPABASE_URL) {
  console.error('ERROR: SUPABASE_URL is not set in .env');
  process.exit(1);
}
if (!SUPABASE_SERVICE_ROLE_KEY) {
  console.error('ERROR: SUPABASE_SERVICE_ROLE_KEY is not set in .env');
  process.exit(1);
}

const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

// ---------------------------------------------------------------------------
// Mapping helpers
// ---------------------------------------------------------------------------
function toSnake(obj) {
  return Object.fromEntries(
    Object.entries(obj).map(([k, v]) => [
      k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`),
      v
    ])
  );
}

// ---------------------------------------------------------------------------
// Read and parse the export file
// ---------------------------------------------------------------------------
const exportFilePath = process.argv[2];
if (!exportFilePath) {
  console.error('Usage: node migrate-data.js <path-to-export.json>');
  process.exit(1);
}

let exportData;
try {
  const raw = readFileSync(resolve(process.cwd(), exportFilePath), 'utf-8');
  exportData = JSON.parse(raw);
} catch (err) {
  console.error(`ERROR reading export file: ${err.message}`);
  process.exit(1);
}

// ---------------------------------------------------------------------------
// Fetch existing profiles to validate FK references
// ---------------------------------------------------------------------------
async function fetchValidProfileIds() {
  const { data, error } = await supabase.from('profiles').select('id');
  if (error) throw new Error(`Failed to fetch profiles: ${error.message}`);
  return new Set((data || []).map((row) => row.id));
}

// ---------------------------------------------------------------------------
// Migrate daily_stocks
// ---------------------------------------------------------------------------
async function migrateDailyStocks(stocks) {
  const rows = stocks || [];
  let inserted = 0;
  let skipped = 0;

  for (const item of rows) {
    const row = toSnake({
      date: item.date,
      openingAmount: item.openingAmount || 0,
      openingSim: item.openingSim || 0,
      flexy: item.flexy || 0,
      flexyClaim1: item.flexyClaim1 || 0,
      flexyClaim2: item.flexyClaim2 || 0,
      sim: item.sim || 0
    });

    const { error } = await supabase.from('daily_stocks').insert(row);
    if (error) {
      console.warn(`  SKIP daily_stock date=${item.date}: ${error.message}`);
      skipped++;
    } else {
      inserted++;
    }
  }

  return { total: rows.length, inserted, skipped };
}

// ---------------------------------------------------------------------------
// Migrate allocations
// ---------------------------------------------------------------------------
async function migrateAllocations(allocations, validProfileIds) {
  const rows = allocations || [];
  let inserted = 0;
  let skipped = 0;

  for (const item of rows) {
    if (!validProfileIds.has(item.fscId)) {
      console.warn(`  SKIP allocation id=${item.id}: fsc_id=${item.fscId} not found in profiles`);
      skipped++;
      continue;
    }

    const row = toSnake({
      date: item.date,
      fscId: item.fscId,
      openingBalance: item.openingBalance || 0,
      openingSim: item.openingSim || 0,
      autoRefill1: item.autoRefill1 || 0,
      autoRefill2: item.autoRefill2 || 0,
      autoRefill3: item.autoRefill3 || 0,
      ecManual1: item.ecManual1 || 0,
      ecManual2: item.ecManual2 || 0,
      sim: item.sim || 0
    });

    const { error } = await supabase.from('allocations').insert(row);
    if (error) {
      console.warn(`  SKIP allocation id=${item.id}: ${error.message}`);
      skipped++;
    } else {
      inserted++;
    }
  }

  return { total: rows.length, inserted, skipped };
}

// ---------------------------------------------------------------------------
// Migrate sales
// ---------------------------------------------------------------------------
async function migrateSales(sales, validProfileIds) {
  const rows = sales || [];
  let inserted = 0;
  let skipped = 0;

  for (const item of rows) {
    if (!validProfileIds.has(item.fscId)) {
      console.warn(`  SKIP sale id=${item.id}: fsc_id=${item.fscId} not found in profiles`);
      skipped++;
      continue;
    }

    const row = toSnake({
      date: item.date,
      fscId: item.fscId,
      allocationId: item.allocationId || null,
      openingBalance: item.openingBalance || 0,
      autoRefill1: item.autoRefill1 || 0,
      autoRefill2: item.autoRefill2 || 0,
      autoRefill3: item.autoRefill3 || 0,
      ecManual1: item.ecManual1 || 0,
      ecManual2: item.ecManual2 || 0,
      sim: item.sim || 0,
      openingSim: item.openingSim || 0,
      closingBalance: item.closingBalance || 0,
      closingSim: item.closingSim || 0,
      previousShort: item.previousShort || 0,
      saleTotal: item.saleTotal || 0,
      saleAmount: item.saleAmount || 0,
      shortAmount: item.shortAmount || 0,
      remarks: item.remarks || '',
      status: item.status || 'Draft',
      submittedBy: item.submittedBy || null,
      submittedAt: item.submittedAt || null,
      reviewedBy: item.reviewedBy || null,
      reviewedAt: item.reviewedAt || null,
      reviewNote: item.reviewNote || ''
    });

    const { error } = await supabase.from('sales').insert(row);
    if (error) {
      console.warn(`  SKIP sale id=${item.id}: ${error.message}`);
      skipped++;
    } else {
      inserted++;
    }
  }

  return { total: rows.length, inserted, skipped };
}

// ---------------------------------------------------------------------------
// Main
// ---------------------------------------------------------------------------
async function main() {
  console.log('=== Airtel Distribution Stock — localStorage → Supabase Migration ===\n');

  console.log('Fetching existing profiles from Supabase…');
  const validProfileIds = await fetchValidProfileIds();
  console.log(`  Found ${validProfileIds.size} profile(s).\n`);

  // daily_stocks
  console.log('Migrating daily_stocks…');
  const stockStats = await migrateDailyStocks(exportData.dailyStocks);
  console.log(`  Total: ${stockStats.total}, Inserted: ${stockStats.inserted}, Skipped: ${stockStats.skipped}\n`);

  // allocations
  console.log('Migrating allocations…');
  const allocStats = await migrateAllocations(exportData.allocations, validProfileIds);
  console.log(`  Total: ${allocStats.total}, Inserted: ${allocStats.inserted}, Skipped: ${allocStats.skipped}\n`);

  // sales
  console.log('Migrating sales…');
  const saleStats = await migrateSales(exportData.sales, validProfileIds);
  console.log(`  Total: ${saleStats.total}, Inserted: ${saleStats.inserted}, Skipped: ${saleStats.skipped}\n`);

  // Summary
  const totalAttempted = stockStats.total + allocStats.total + saleStats.total;
  const totalInserted = stockStats.inserted + allocStats.inserted + saleStats.inserted;
  const totalSkipped = stockStats.skipped + allocStats.skipped + saleStats.skipped;
  console.log('=== Migration Summary ===');
  console.log(`  Rows attempted : ${totalAttempted}`);
  console.log(`  Rows inserted  : ${totalInserted}`);
  console.log(`  Rows skipped   : ${totalSkipped}`);
  console.log('\nMigration complete.');
}

main().catch((err) => {
  console.error('FATAL:', err.message);
  process.exit(1);
});
