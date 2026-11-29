# LocalPro → Carefellow migration

Handover section 15. Script: `scripts/migrate-localpro.ts` (`npm run migrate -- --business <slug> --dry-run`).

The LocalPro source was not available while this was written. The mapping below
comes from the handover's data model (section 7). Before the first live run,
compare it against a real LocalPro export (`--dry-run` prints one mapped sample per
collection), and fix the mappers marked **VERIFY** in the script.

## Order per business

1. `--dry-run` on the demo copy (`city-care-hospital-demo`). Check the samples and counts.
2. Live run on the demo copy, then click through Carefellow as the owner.
3. Asad Clinic, then the hospitals, one at a time, at night.
4. For each: LocalPro read-only for that business → final run (safe to repeat: upsert by `_id`) → checks match → switch users to carefellow.pk → keep LocalPro read-only for 30 days.

Needs `LOCALPRO_MONGODB_URI` (read-only user) and `MONGODB_URI` in `.env.local`.

## Collection mapping

`_id`s are kept everywhere, so references survive. Users keep their bcrypt hashes, so passwords keep working.

| LocalPro | Carefellow | Change |
|---|---|---|
| businesses | businesses | as is: settings and subscription (plan, amount, end date, outstanding balance) unchanged |
| branches, users, departments, patients | same | as is |
| doctors | doctors | commission rules → `commission: { opd, ipd_visit, diagnostics, ot }` each `{ type: 'percent' \| 'fixed', value }` **VERIFY** |
| testcatalogs | services | `category: 'lab'` default; parameters with ranges kept |
| tokens | tokens | flat `consultationFee / discount / tests[] / pharmacyAmount / refunds` → `charges[]` lines (F3); `payment` → `payments[]` **VERIFY** |
| visits | prescriptions | only visits with medicines; `prescription[]` → `medicines` **VERIFY** |
| testresults | diagnosticorders | values per parameter **VERIFY** |
| wards, beds, otrooms | same | as is |
| admissions | admissions | `doctorVisits[] / tests[] / pharmacyAmount` → `charges[]`; `advance / payments[] / finalPayment / creditAmount` → `payments[]` (advance, deposit, returned, final, credit); discharge fields → `discharge{}`. Room charge is recomputed from `stays[]`. **VERIFY** |
| otbookings | procedures | surgeon, room, charge, status `done` → `completed` (F4) |
| products, suppliers, purchases, sales | same | batches keep their `_id`s (FIFO and returns point at them) |
| cashtransactions, cashshifts | same | as is |
| doctorearnings, doctorpayouts | same | as is (Carefellow earnings are append-only deltas; old rows are already final) |
| staffs, attendances, dutyrosters, leaverequests, staffadvances, payrolls | same | as is |
| expenses, auditlogs | same | as is |
| subscriptions | subscriptionentries | charge / payment rows; old `LP-INV-…` numbers kept on old rows |
| heldcarts, notifications, pushsubscriptions, supplierlogs (photos) | not moved | parked carts and alerts are short-lived; photos wait for file storage |

## Counters (15.3)

Every LocalPro counter is copied with `$max`, so numbers continue and never go back:
MR, treatment, ADM, ER, sale invoice, DP payout, gate pass. Daily token counters restart each day anyway.
New subscription invoices continue as `CF-INV-0001…` (platform-wide counter).

## Checks after each run (15.6)

The script prints ✓/✗ for: patient count, open admissions, patient credit total,
supplier balance total, cash-ledger "in" total. **Do not cut over** unless all match.
Also check by hand: today's cash on the Daily Summary, stock value on Medicines,
and two or three open admissions' bills against LocalPro.

## Parity rules (section 8) → tests

| # | Rule | Test |
|---|---|---|
| 1–2 | Token totals: refunds, khata, Sehat Card | `tests/opd.test.ts` |
| 3–4 | Room charge 24h / calendar / hourly; each stay at its bed's rate | `tests/ipd.test.ts` |
| 5–6 | Discharge blockers, unpaid → khata | bill formula in `tests/ipd.test.ts`; blockers + khata checked in the browser 2026-11-29 |
| 7–8 | Ward pharmacy, FIFO by expiry | `tests/pharmacy.test.ts` |
| 9 | Commission cap, discount mode, reversal | `tests/commission.test.ts` |
| 10 | Shift expected cash, approval by someone else | checked in the browser 2026-11-28 (no unit test yet) |
| 11 | Audit log append-only | model has no update/delete routes |
| 12 | Soft delete products; supplier balance only via purchases/payments | `src/lib/server/pharmacy.ts` |
| 13 | Subscription ×5 / ×10, add-ons before multiplier, custom wins | `tests/subscription.test.ts` |
| HR | Payroll unpaid days, advance recovery | `tests/hr.test.ts` |
