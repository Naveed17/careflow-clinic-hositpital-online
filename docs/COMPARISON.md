# Carefellow: CareFlow vs LocalPro (handover section 14)

For each area: what CareFlow (`D:\clinical-app`, v1.0.98) has, what LocalPro has
(handover sections 6–8), what Carefellow takes, and why.

Rule for every row: **design and screens come from CareFlow; business rules,
numbering, formulas and prints come from LocalPro** (live hospitals use them),
unless the row says otherwise.

| Area | CareFlow | LocalPro | Carefellow takes | Why |
|---|---|---|---|---|
| Stack | Electron + Vite + React 19, Express + tRPC, Prisma | Next.js 16, React 19, JS | **Next.js 16 + TypeScript**, Route Handlers | Owner decision. Online, one deploy, TS catches mistakes |
| Database | SQLite, one file per clinic, no tenant field | MongoDB + Mongoose, `businessId` on every doc | **MongoDB + Mongoose 9**, replica set | Owner decision. LocalPro data moves with same `_id`s; transactions need a replica set |
| Auth | Email + password, JWT 8h, per-install secret | JWT (`jose`) httpOnly cookie, bcrypt, email OTP step 2, impersonation | **`jose` httpOnly cookie, bcrypt, 12h**, lockout after 5 wrong tries, password change logs out other sessions. OTP + impersonation: later (needs SMTP) | LocalPro model; CareFlow has no OTP |
| Theme, layout | MUI 7, green `#16a34a`, 60px icon rail, glass topbar with pill tabs, galaxy login | Tailwind + shadcn | **CareFlow, copied file for file** (`src/theme`) | Owner decision |
| Dark mode | Yes | Yes | CareFlow's | Same |
| Tenancy + branches | None (one clinic per install) | Business → Branches; staff tied to branch; owner switches | **LocalPro**; `businessId`/`branchId` taken from session only | Online multi-hospital |
| Roles | admin, doctor, receptionist, lab_technician, pharmacist | 9 roles per type (4.2) | **LocalPro roles** | Hospitals need nurse, manager, accountant, owner |
| Module access | Route → role list, licence flags | Per-user `moduleAccess`, defaults by role + type, `disabledModules` | **LocalPro** (`src/lib/access.ts`) | Owner edits per user |
| Action permissions | Role checks on some routes only (none on tokens) | Mostly UI-only | **Checked on the server on every action** (`withApi`) | Fixes both apps' gap |
| Patient registration | MR number, name split first/last, blood group, allergies, documents | MR (start setting), guardian S/O·D/O·W/O·B/O, CNIC, age unit, WhatsApp, family-phone duplicate check, khata | **LocalPro fields + duplicate check, CareFlow form/dialog design and documents panel** | Pakistan fields from LocalPro; CareFlow docs panel is better |
| Appointments | Full: calendar, recurring, WhatsApp reminder | ❌ none | **CareFlow** | Only CareFlow has it |
| Doctor profiles + schedule | Weekly schedule, attendance check-in/out, fee, photo | Department, PMDC, fee, timings, signature, commission rules | **Merge**: CareFlow schedule + attendance, LocalPro PMDC/signature/commission | Both have useful parts |
| OPD tokens | Per-doctor number, priority, vitals, notes, fee/discount/collect later | Token types, fee types, departments, numbering scope, Sehat Card, treatment no., referred by | **LocalPro rules, CareFlow screens** (Tokens page, Waiting Room) | Live hospitals' rules |
| Token numbering | `MAX()+1`, per doctor, UTC date bug | Atomic counter, PK time, hospital/dept/doctor scope | **Atomic counter, PK time, 3 scopes** (`lib/server/sequence.ts`, `lib/tz.ts`) | Fixes CareFlow issues 1, 6, 7 |
| Waiting room + TV display | Yes, with voice announce (TTS) | Display screen | **CareFlow** (voice included) | Better |
| Token bill | Consultation only | Consultation + tests + pharmacy amount + photos + refunds per line | **LocalPro**, as charge lines (F3) | Live hospitals use it |
| Refunds | Total only, no reason, any role | Amount + reason per line, audit logged | **LocalPro + ledger row per refund + `canRefund` permission** | Fixes CareFlow issue 3, 4 |
| Delete token | Hard delete | Cancel & refund | **Cancel only (soft), with reason** | Fixes CareFlow issue 2 |
| Doctor Panel / e-Rx | Prescription pad, medicine picker, print, AI suggest | Vitals, templates, follow-up, referral, signature | **Merge**: CareFlow pad + print design, LocalPro templates/follow-up/signature | Both |
| Lab | Free-text test, report builder (rich text), report PDF | Test catalogue, parameters, ranges, High/Low flags, one queue for OPD+IPD | **LocalPro catalogue on one `DiagnosticOrder` (F5) + CareFlow report builder for narrative reports** | Covers numeric and narrative |
| Pharmacy | Medicine catalogue + batches + expiry | Full: products, batches FIFO, purchases, suppliers, POS offline, returns, credit, write-offs, ward pharmacy | **LocalPro** | CareFlow's is only a catalogue |
| IPD, ER, bed board, OT | ❌ | Full (6.7–6.10) | **LocalPro rules**, OT on Procedure engine (F4) | Live hospitals |
| Doctor commission + payouts | ❌ | Full (6.11) | **LocalPro** | Live hospitals |
| Cash shifts + ledger | ❌ (money on Token row) | CashTransaction ledger, shifts, X/Z | **LocalPro** (`models/CashTransaction.ts`) | Reports from the ledger |
| Staff / HR | ❌ (users only) | Attendance, roster, leave, advances, payroll | **LocalPro** | Only LocalPro has it |
| Expenses | ❌ | Yes | **LocalPro** | Same |
| Reports | OPD reports + statistics charts | 12 reports (6.15) | **LocalPro list, built on the ledger; CareFlow chart style** | Same |
| Activity log | Recycle bin only | Append-only AuditLog | **LocalPro AuditLog (blocked updates) + CareFlow recycle bin idea for soft-deleted records** | Both |
| Prints | Token slip, prescription PDF, invoice, lab report, OPD report | Token receipt + Urdu consent, test slip, medicine receipt, A4 bills, gate pass, X/Z, barcode | **LocalPro contents, CareFlow look**; print CSS forces white paper | Handover 6.18 |
| Notifications | Realtime toasts (socket), WhatsApp Cloud API | Web push, email, WhatsApp link | **Both**: in-app realtime + WhatsApp; push later | |
| Chat | Staff chat with voice notes | ❌ | **CareFlow** (later) | Only CareFlow has it |
| AI assistant | Groq chat/summarize | ❌ | Later, optional | Not core |
| Offline | Whole app offline (local DB) + LAN sync | POS only (IndexedDB queue) | **POS offline (LocalPro) + "don't lose the form, keep printing" on counters** | Online product; full offline only where it matters |
| Super admin + billing | Licence server (separate) | Tenants, plans, two-step invoices, ledger | **LocalPro**, invoice prefix `CF-INV-` | Live billing |
| Backup | Google Drive / cloud vault | Server-side | Server-side MongoDB backups | Online product |

## Decisions recorded

- **Money:** whole rupees as `Number` (same meaning as LocalPro, so migration needs no conversion). Always rounded via `rs()`.
- **Time:** every "today" uses `Asia/Karachi` via `lib/tz.ts`. Never `toISOString().slice(0,10)`.
- **IDs:** MongoDB `ObjectId`; LocalPro `_id`s are kept on migration.
- **Files:** object storage (R2/S3) with URLs, never inline in Mongo (handover 11.5). To be set up when the first upload screen is built.
