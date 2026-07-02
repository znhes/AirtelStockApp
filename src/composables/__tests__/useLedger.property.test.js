// Feature: supabase-netlify-migration
// Property-based tests for useLedger.js

import { describe, it, expect, beforeEach, vi } from 'vitest';
import * as fc from 'fast-check';

// Mock supabase.js at the top level — vi.mock is hoisted to the top automatically
vi.mock('../../lib/supabase.js', () => {
  // We create a controllable mock that tests can manipulate
  return {
    supabase: {
      auth: {
        getSession: vi.fn().mockResolvedValue({ data: { session: { access_token: 'fake-token' } } })
      },
      from: vi.fn()
    }
  };
});

import { toCamel, toSnake } from '../useLedger.js';

// ---------------------------------------------------------------------------
// Property 1: snake_case ↔ camelCase round-trip
// Validates: Requirements 8.9
// ---------------------------------------------------------------------------
describe('Property 1: snake_case ↔ camelCase round-trip', () => {
  it('toCamel then toSnake returns an object identical to the original', () => {
    // Generate objects whose keys contain only lowercase letters and underscores
    // Pattern: starts with letter, can have underscore-separated segments, no double underscore
    const snakeCaseKeyArb = fc
      .stringOf(fc.constantFrom('a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j', 'k', 'l', 'm', 'n', 'o', 'p', 'q', 'r', 's', 't', 'u', 'v', 'w', 'x', 'y', 'z', '_'), { minLength: 1, maxLength: 15 })
      .filter((s) =>
        /^[a-z]/.test(s) &&    // starts with lowercase letter
        !s.includes('__') &&   // no double underscores
        !s.endsWith('_') &&    // no trailing underscore
        !/[A-Z0-9]/.test(s)   // no uppercase or digits
      );

    const snakeObjectArb = fc.dictionary(
      snakeCaseKeyArb,
      fc.oneof(fc.integer({ min: -1000, max: 1000 }), fc.constant(null), fc.boolean()),
      { minKeys: 1, maxKeys: 8 }
    );

    fc.assert(
      fc.property(snakeObjectArb, (obj) => {
        const roundTripped = toSnake(toCamel(obj));
        expect(roundTripped).toEqual(obj);
      }),
      { numRuns: 100 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 4: deleteUser constraint guard
// Validates: Requirements 7.4
// ---------------------------------------------------------------------------
describe('Property 4: deleteUser constraint guard', () => {
  let useLedger;

  beforeEach(async () => {
    // Re-import after mock is set up
    const mod = await import('../useLedger.js');
    useLedger = mod.useLedger;
  });

  it('deleteUser returns non-empty error and does not reduce state.users when user has allocations', async () => {
    const ledger = useLedger();

    await fc.assert(
      fc.asyncProperty(fc.uuid(), async (userId) => {
        // Seed state
        ledger.state.users = [{ id: userId, name: 'Test User', role: 'FSC' }];
        ledger.state.allocations = [{
          id: 'al-1', date: '2024-01-01', fscId: userId,
          openingBalance: 0, openingSim: 0, autoRefill1: 0, autoRefill2: 0,
          autoRefill3: 0, ecManual1: 0, ecManual2: 0, sim: 0
        }];
        ledger.state.sales = [];

        const initialUserCount = ledger.state.users.length;
        const result = await ledger.deleteUser(userId);

        // Must return a non-empty error string
        expect(typeof result).toBe('string');
        expect(result.length).toBeGreaterThan(0);

        // Must not reduce state.users
        expect(ledger.state.users.length).toBe(initialUserCount);
      }),
      { numRuns: 50 }
    );
  });

  it('deleteUser returns non-empty error when user is referenced in sales', async () => {
    const ledger = useLedger();

    await fc.assert(
      fc.asyncProperty(fc.uuid(), async (userId) => {
        ledger.state.users = [{ id: userId, name: 'Test User', role: 'FSC' }];
        ledger.state.allocations = [];
        ledger.state.sales = [{
          id: 'sa-1', date: '2024-01-01', fscId: userId,
          status: 'Draft', saleAmount: 0, closingBalance: 0, closingSim: 0
        }];

        const initialUserCount = ledger.state.users.length;
        const result = await ledger.deleteUser(userId);

        expect(typeof result).toBe('string');
        expect(result.length).toBeGreaterThan(0);
        expect(ledger.state.users.length).toBe(initialUserCount);
      }),
      { numRuns: 50 }
    );
  });
});

// ---------------------------------------------------------------------------
// Property 6: state preservation on mutation failure
// Validates: Requirements 13.3, 9.5
// ---------------------------------------------------------------------------
describe('Property 6: state preservation on mutation failure', () => {
  let useLedger;
  let supabaseMock;

  beforeEach(async () => {
    const mod = await import('../useLedger.js');
    useLedger = mod.useLedger;

    // Get the mocked supabase to configure it for failure
    const supabaseModule = await import('../../lib/supabase.js');
    supabaseMock = supabaseModule.supabase;
  });

  it('saveDailyStock failure preserves state.dailyStocks length and contents', async () => {
    // Configure the mock to always fail on upsert
    const failingChain = {
      select: vi.fn().mockReturnThis(),
      single: vi.fn().mockResolvedValue({ data: null, error: { message: 'Simulated DB error' } }),
      upsert: vi.fn().mockReturnThis(),
      insert: vi.fn().mockReturnThis(),
      update: vi.fn().mockReturnThis(),
      delete: vi.fn().mockReturnThis(),
      eq: vi.fn().mockReturnThis()
    };
    supabaseMock.from.mockReturnValue(failingChain);

    const ledger = useLedger();

    const stockArb = fc.record({
      id: fc.uuid(),
      date: fc.date({ min: new Date('2020-01-01'), max: new Date('2025-12-31') }).map((d) => d.toISOString().slice(0, 10)),
      openingAmount: fc.integer({ min: 0, max: 100000 }),
      openingSim: fc.integer({ min: 0, max: 500 }),
      flexy: fc.integer({ min: 0, max: 50000 }),
      flexyClaim1: fc.integer({ min: 0, max: 10000 }),
      flexyClaim2: fc.integer({ min: 0, max: 10000 }),
      sim: fc.integer({ min: 0, max: 200 })
    });

    await fc.assert(
      fc.asyncProperty(fc.array(stockArb, { minLength: 1, maxLength: 3 }), async (stocks) => {
        // Use unique dates to avoid the duplicate-date early-return validation path
        const uniqueStocks = stocks.map((s, i) => ({ ...s, date: `2020-0${(i % 9) + 1}-01` }));
        const deduped = uniqueStocks.filter((s, i, arr) => arr.findIndex((x) => x.date === s.date) === i);

        ledger.state.dailyStocks = [...deduped];
        const beforeLength = ledger.state.dailyStocks.length;

        // Use a date not in current state to avoid the sync duplicate-date guard
        await ledger.saveDailyStock({
          date: '2099-12-31',
          openingAmount: 0, openingSim: 0, flexy: 0, flexyClaim1: 0, flexyClaim2: 0, sim: 0
        }, '');

        // State length must be preserved after a Supabase failure
        expect(ledger.state.dailyStocks.length).toBe(beforeLength);
      }),
      { numRuns: 30 }
    );
  });
});
