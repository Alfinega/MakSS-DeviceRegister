# Architecture (28 Dec 2026)

```mermaid
flowchart LR
  B[Staff browser] --> P[Pages and forms<br/>src/app]
  P --> A[Server actions<br/>src/app/actions.ts]
  A --> S[Rules and permissions<br/>src/lib/services]
  P --> S
  S --> D[(PostgreSQL)]
  A -.sign-in.-> BA[Better Auth]
  BA --> D
```

## Where things live
| Part | Place |
|---|---|
| Tables, checks and append-only guards | `db/001_init.sql` |
| Who can do what | `src/lib/permissions.ts` |
| The school's open decisions, and what happens meanwhile | `src/lib/settings.ts` |
| Every input rule (Zod) | `src/lib/schemas.ts` |
| Applications, approval, equipment, lookup | `src/lib/services/devices.ts` |
| Storage desk and requests to use devices elsewhere | `src/lib/services/storage.ts` |
| Cases, levels, reviews and held items | `src/lib/services/cases.ts` |
| Learners, import, leaving and erasing | `src/lib/services/learners.ts` |
| Reports, workbooks and activity log | `src/lib/services/reports.ts` |
| Decisions, terms, places, staff accounts, sign-in limit | `src/lib/services/admin.ts` |

## Two states for each device
- **Status** says whether it is allowed: pending, approved, rejected, suspended, removed.
- **Custody** says where it is: home, storage, in_use, held, missing. School equipment is always on_site and has a condition instead.

## Guards in the database, behind the code
Unique live serial number; one open hold per device; no approval without both signatures; no approval with a SIM card in; level 3 and 4 items and phones go back to a parent only; `movement` and `audit_log` refuse change and deletion.

## To extend it
- **A new kind of device or equipment:** add a row to `device_type`. No code changes.
- **A new kind of case:** add a row to `incident_type`.
- **A new decision:** add an entry to `SETTINGS`, then use it in a service.
- **The biodata system:** `learner.biodata_ref` is ready to hold its learner id. See T-006.

## Live (added 28 Dec 2026)
```mermaid
flowchart LR
  B[Staff browser] -->|HTTPS| V[Next.js on Vercel, Singapore]
  V -->|secure WebSocket, signed identity| A[Alffy database API on cPanel]
  A --> D[(PostgreSQL 10)]
```
`src/lib/db.ts` uses `ALFFY_DB_URL` when it is set, and `DATABASE_URL` otherwise.
