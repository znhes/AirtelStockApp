# Airtel Distribution Stock App

Vue 3 frontend for Airtel distribution stock handling, manager daily stock, FSC allocation, FSC daily sale drafts, approver review, approved sales totals, and short amount carry-forward.

## Run Locally

```bash
npm install
npm run dev
```

## Build

```bash
npm run build
```

## Netlify

Connect this repository/folder to Netlify. Netlify will use:

- Build command: `npm run build`
- Publish directory: `dist`

## Current Data Layer

The current version uses browser `localStorage` so the full workflow can be tested immediately without a backend.
For production, connect Supabase for shared multi-user data, login, roles, and audit history.

## Workflow

- Manager adds one daily stock record per date with opening amount, Flexy, Flexy claims, and SIM count.
- Manager allocates amount and SIM stock to FSC users.
- FSC users create daily sale reports as drafts, edit/delete drafts, then submit for approval.
- The app calculates sale total from allocated balance minus closing balance.
- Sale amount received can be different from calculated sale total; the difference becomes short carry-forward.
- Approved reports update total approved sales.

## Code Structure

- `src/App.vue`: app shell, role switcher, and section navigation.
- `src/composables/useLedger.js`: shared stock, allocation, sale, approval, and report logic.
- `src/components/DailyStockView.vue`: manager daily stock list and create/edit form.
- `src/components/AllocationView.vue`: manager FSC allocation list and create/edit form.
- `src/components/FscSaleView.vue`: FSC sale report list, draft form, and submit flow.
- `src/components/ApprovalsView.vue`: approver review page.
- `src/components/ReportsView.vue`: approved sales report and CSV export.
- `src/components/shared/`: reusable input and read-only display components.
