// Feature: supabase-netlify-migration
// Unit tests for mapping functions and sync validators in useLedger.js

// Mock supabase.js so the module can be imported without env vars
import { describe, it, expect, beforeEach, vi } from 'vitest';

vi.mock('../../lib/supabase.js', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      getUser: vi.fn().mockResolvedValue({ data: { user: null }, error: null })
    },
    from: vi.fn().mockReturnValue({
      select: vi.fn().mockResolvedValue({ data: [], error: null }),
      insert: vi.fn().mockResolvedValue({ data: [], error: null }),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      upsert: vi.fn().mockReturnThis(),
      eq: vi.fn().mockResolvedValue({ data: [], error: null }),
      single: vi.fn().mockResolvedValue({ data: {}, error: null })
    })
  }
}));

import { toCamel, toSnake, profileToCamel, validateSale, useLedger } from '../useLedger.js';

// ---------------------------------------------------------------------------
// toCamel
// ---------------------------------------------------------------------------
describe('toCamel', () => {
  it('converts fsc_id to fscId', () => {
    expect(toCamel({ fsc_id: 'abc' })).toEqual({ fscId: 'abc' });
  });

  it('converts opening_balance to openingBalance', () => {
    expect(toCamel({ opening_balance: 1000 })).toEqual({ openingBalance: 1000 });
  });

  it('converts auto_refill1 to autoRefill1', () => {
    expect(toCamel({ auto_refill1: 500 })).toEqual({ autoRefill1: 500 });
  });

  it('converts flexy_claim1 to flexyClaim1', () => {
    expect(toCamel({ flexy_claim1: 200 })).toEqual({ flexyClaim1: 200 });
  });

  it('converts review_note to reviewNote', () => {
    expect(toCamel({ review_note: 'ok' })).toEqual({ reviewNote: 'ok' });
  });

  it('does not alter keys without underscores', () => {
    expect(toCamel({ date: '2024-01-01', status: 'Draft' })).toEqual({
      date: '2024-01-01',
      status: 'Draft'
    });
  });

  it('handles multiple fields at once', () => {
    const input = { fsc_id: '1', opening_balance: 100, opening_sim: 5 };
    expect(toCamel(input)).toEqual({ fscId: '1', openingBalance: 100, openingSim: 5 });
  });
});

// ---------------------------------------------------------------------------
// toSnake
// ---------------------------------------------------------------------------
describe('toSnake', () => {
  it('converts fscId to fsc_id', () => {
    expect(toSnake({ fscId: 'abc' })).toEqual({ fsc_id: 'abc' });
  });

  it('converts openingBalance to opening_balance', () => {
    expect(toSnake({ openingBalance: 1000 })).toEqual({ opening_balance: 1000 });
  });

  it('converts autoRefill1 to auto_refill1', () => {
    expect(toSnake({ autoRefill1: 500 })).toEqual({ auto_refill1: 500 });
  });

  it('converts flexyClaim1 to flexy_claim1', () => {
    expect(toSnake({ flexyClaim1: 200 })).toEqual({ flexy_claim1: 200 });
  });

  it('converts reviewNote to review_note', () => {
    expect(toSnake({ reviewNote: 'ok' })).toEqual({ review_note: 'ok' });
  });

  it('does not alter keys already in snake_case', () => {
    expect(toSnake({ date: '2024-01-01', status: 'Draft' })).toEqual({
      date: '2024-01-01',
      status: 'Draft'
    });
  });

  it('handles multiple fields at once', () => {
    const input = { fscId: '1', openingBalance: 100, openingSim: 5 };
    expect(toSnake(input)).toEqual({ fsc_id: '1', opening_balance: 100, opening_sim: 5 });
  });
});

// ---------------------------------------------------------------------------
// profileToCamel
// ---------------------------------------------------------------------------
describe('profileToCamel', () => {
  it('maps display_name to name (not displayName)', () => {
    const row = { id: 'u1', display_name: 'Alice', role: 'FSC' };
    const result = profileToCamel(row);
    expect(result.name).toBe('Alice');
    expect(result.displayName).toBeUndefined();
  });

  it('keeps id and role through toCamel pass', () => {
    const row = { id: 'u1', display_name: 'Alice', role: 'Manager' };
    const result = profileToCamel(row);
    expect(result.id).toBe('u1');
    expect(result.role).toBe('Manager');
  });

  it('does not include display_name key in the result', () => {
    const row = { id: 'u1', display_name: 'Alice', role: 'Admin' };
    const result = profileToCamel(row);
    expect(result).not.toHaveProperty('display_name');
  });
});

// ---------------------------------------------------------------------------
// validateSale — uses module-level state from the useLedger singleton
// ---------------------------------------------------------------------------
describe('validateSale', () => {
  let ledger;

  beforeEach(() => {
    ledger = useLedger();
    // Reset state for each test
    ledger.state.allocations = [];
    ledger.state.dailyStocks = [];
    ledger.state.sales = [];
    ledger.state.users = [];
  });

  it('returns error when no allocation exists for fsc+date', () => {
    const form = { fscId: 'fsc-1', date: '2024-01-01', closingBalance: 0, closingSim: 0, saleAmount: 0 };
    const result = validateSale(form);
    expect(result).toBeTruthy();
    expect(result).toContain('allocation');
  });

  it('returns error when closing balance exceeds allocation total', () => {
    ledger.state.allocations.push({
      id: 'al-1',
      date: '2024-01-01',
      fscId: 'fsc-1',
      openingBalance: 1000,
      openingSim: 5,
      autoRefill1: 4000,
      autoRefill2: 0,
      autoRefill3: 0,
      ecManual1: 0,
      ecManual2: 0,
      sim: 10
    });
    // total balance = 1000 + 4000 = 5000; closing = 6000 > 5000 → error
    const form = { fscId: 'fsc-1', date: '2024-01-01', closingBalance: 6000, closingSim: 0, saleAmount: 0 };
    const result = validateSale(form);
    expect(result).toBeTruthy();
    expect(result.toLowerCase()).toContain('closing balance');
  });

  it('returns empty string for valid form', () => {
    ledger.state.allocations.push({
      id: 'al-1',
      date: '2024-01-01',
      fscId: 'fsc-1',
      openingBalance: 1000,
      openingSim: 5,
      autoRefill1: 2000,
      autoRefill2: 0,
      autoRefill3: 0,
      ecManual1: 0,
      ecManual2: 0,
      sim: 10
    });
    const form = { fscId: 'fsc-1', date: '2024-01-01', closingBalance: 500, closingSim: 3, saleAmount: 2000 };
    expect(validateSale(form)).toBe('');
  });
});

// ---------------------------------------------------------------------------
// buildSalePayload — saleTotal and shortAmount computation
// ---------------------------------------------------------------------------
describe('buildSalePayload', () => {
  let ledger;

  beforeEach(() => {
    ledger = useLedger();
    ledger.state.allocations = [];
    ledger.state.sales = [];
  });

  it('computes saleTotal as allocationTotalBalance minus closingBalance', () => {
    ledger.state.allocations.push({
      id: 'al-1',
      date: '2024-01-01',
      fscId: 'fsc-1',
      openingBalance: 1000,
      openingSim: 0,
      autoRefill1: 2000,
      autoRefill2: 0,
      autoRefill3: 0,
      ecManual1: 0,
      ecManual2: 0,
      sim: 0
    });
    // total balance = 1000 + 2000 = 3000; closingBalance = 1000; saleTotal = 2000
    const form = { fscId: 'fsc-1', date: '2024-01-01', closingBalance: 1000, closingSim: 0, saleAmount: 2000, remarks: '' };
    const payload = ledger.buildSalePayload(form, 'Draft');
    expect(payload.saleTotal).toBe(2000);
  });

  it('computes shortAmount correctly: previousShort + saleTotal - saleAmount', () => {
    ledger.state.allocations.push({
      id: 'al-1',
      date: '2024-01-01',
      fscId: 'fsc-1',
      openingBalance: 1000,
      openingSim: 0,
      autoRefill1: 2000,
      autoRefill2: 0,
      autoRefill3: 0,
      ecManual1: 0,
      ecManual2: 0,
      sim: 0
    });
    // saleTotal = 2000, saleAmount = 1500, previousShort = 0 → shortAmount = 500
    const form = { fscId: 'fsc-1', date: '2024-01-01', closingBalance: 1000, closingSim: 0, saleAmount: 1500, remarks: '' };
    const payload = ledger.buildSalePayload(form, 'Draft');
    expect(payload.shortAmount).toBe(500);
  });

  it('shortAmount is 0 when saleAmount >= saleTotal', () => {
    ledger.state.allocations.push({
      id: 'al-1',
      date: '2024-01-01',
      fscId: 'fsc-1',
      openingBalance: 500,
      openingSim: 0,
      autoRefill1: 500,
      autoRefill2: 0,
      autoRefill3: 0,
      ecManual1: 0,
      ecManual2: 0,
      sim: 0
    });
    // total = 1000, closing = 200, saleTotal = 800, saleAmount = 1000 > 800 → shortAmount = 0
    const form = { fscId: 'fsc-1', date: '2024-01-01', closingBalance: 200, closingSim: 0, saleAmount: 1000, remarks: '' };
    const payload = ledger.buildSalePayload(form, 'Draft');
    expect(payload.shortAmount).toBe(0);
  });
});
