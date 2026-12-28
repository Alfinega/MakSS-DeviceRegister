# Changes

## C-001, 28 Dec 2026: first version
- **Files:** everything in the folder.
- **Why:** a device register was needed for the Digital Manager's duties.
- **What:** application and approval with tags, lookup, storage in and out, requests to use devices elsewhere, cases with levels and reviews, held items and returns, school equipment, learner import and erasing, 15 school decisions as settings, reports, printed register, label and slip, six Excel workbooks, staff accounts, activity log, demo data.
- **Decisions:** D-001 to D-015.
- **Risks:** R-001 to R-010.
- **Verification:** V-001 to V-010.
- **Not finished:** see TASKS.

## C-002, 28 Dec 2026: the type check works in a fresh copy
- **Files:** `package.json`.
- **Why:** in a new folder, `npm run typecheck` failed until the first build had made the page types.
- **What:** the script makes the page types first, then checks.
- **Verification:** V-010.

## C-003, 28 Dec 2026: ready for a public repo and a live site
- **Files:** `src/lib/services/setup.ts`, `src/app/setup/`, `src/app/actions.ts`, `src/lib/env.ts`, `src/app/login/page.tsx`, `tests/setup.test.ts`, `tests/http/app.test.ts`; wording in `src/lib`, `src/app`, `db`, `tests`, `brain` and `README.md`.
- **Why:** the owner gave the repo and asked for the system to go live.
- **What:** a protected page for the first account; the school's section numbers and wording taken out of the public copy; a check that the site never serves this folder.
- **Decisions:** D-016, D-017. **Risks:** R-011.
- **Verification:** V-011 to V-013.

## C-004, 28 Dec 2026: ready for the live database
- **Files:** `src/lib/db.ts`, `src/lib/alffy-db.ts` (the API's own client, copied), `src/lib/env.ts`, `src/lib/schemas.ts`, `src/lib/services/reports.ts`, `db/000_auth.sql`, `db/001_init.sql`, `db/live/app-rights.sql`, `scripts/migrate.ts`, `scripts/seed-demo.ts`, `vercel.json`, `vitest.config.ts`, `tests/setup.ts`, `tests/helpers.ts`, `tests/database.test.ts`, `tests/storage.test.ts`, `tests/setup.test.ts`, `package.json`.
- **Why:** the site runs on Vercel and the database on the owner's cPanel, which has PostgreSQL 10.
- **What:** the connection through the database API; SQL that runs on version 10 (a trigger in place of a generated column, ids made without the newer built-in function, one column name written with "as"); a login with few rights; the demo refuses the live database. New packages: `ws`, `@vercel/oidc`.
- **Decisions:** D-018 to D-020. **Risks:** R-012, R-013.
- **Verification:** V-014 to V-017.

## C-005, 28 Dec 2026: a plain page when the database can't be reached
- **Files:** `src/app/error.tsx`.
- **Why:** the first try on Vercel, before the database API was open to it, showed a bare server error on the sign-in page.
- **What:** the pages outside the menu now say what to do meanwhile.
- **Verification:** `npm run typecheck`, `npm run build` and 143 of 143 page tests VERIFIED. How the page looks: NOT VERIFIED.

## C-006, 28 Dec 2026: the database API's final client
- **Files:** `src/lib/alffy-db.ts`.
- **Why:** the final version wakes a sleeping API, tries again, and survives a dropped connection.
- **Verification:** V-018, V-019.

## C-007, 28 Dec 2026: live
- **What:** pull request 1 merged into `alffy` on the owner's word to put everything live. Vercel serves it from Singapore, on the live database, which is empty.
- **Verification:** V-020.
- **Not finished:** the owner makes the first account at `/setup`, then removes `SETUP_CODE` from the hosting settings.
