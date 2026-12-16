# Phase 3 — Inventory and finance

## Built and tested

Added inventory with a stock journal, locked check-out and return, low-stock and due-loan notifications, funding allocations, approval reservations, receipt-scoped spending confirmation and immutable reversals. Members see their own loans and requests. Board screens show funding, approvals and expenditure. Private staged R2 media uses verified checksums, image limits and re-encoding before completion.

The isolated database tests cover access to loans, requests, receipts and allocations, rejection of unavailable stock, idempotent return and posting, missing receipts, overspend without an override, and reversal reconciliation. All accumulated local tests and the production build pass.

## Deviations and release gaps

- Database tests exercised duplicate operations and the last-unit refusal in sequence. Parallel-load, mobile upload, actual R2 signing/re-encoding, readability and recovery remain unverified.
- Financial reversal preserves physical inventory. Adjust actual stock separately when the equipment itself is returned.
- Allocation/source lifecycle editing, complete finance audit projections and cross-module archive rules need release coverage.
