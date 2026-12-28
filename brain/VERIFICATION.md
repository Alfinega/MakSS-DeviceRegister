# Verification

All on 28 Dec 2026, on Node 22.24 and PostgreSQL 16, with invented people only.

| ID | What | Command | Result |
|---|---|---|---|
| V-001 | Types | `npm run typecheck` | VERIFIED, no errors |
| V-002 | Rules and permissions, against a real database | `npm test` | VERIFIED, 79 of 79 passed |
| V-003 | Pages over HTTP on the built app: every page for every role, sign-in, one device from application to home, a case to a parent's collection, decisions, import, workbooks | `npm run build && npm run test:http` | VERIFIED, 142 of 142 passed |
| V-004 | The tests notice broken rules | Removed 8 rules one at a time and ran the tests | VERIFIED after one fix: 7 were caught, and the test for the 8th (erasing the reason on a held item) was made stricter |
| V-005 | Backup and restore | `pg_dump -Fc`, `pg_restore` into a new database, compared counts and a checksum of the devices | VERIFIED, the same; the append-only guard came back too |
| V-006 | Known security problems in packages | `npm audit` | VERIFIED, 0 found |
| V-007 | How the pages look | Drew 16 pages with WeasyPrint, a print renderer, at computer width and 4 at phone width | PARTIALLY VERIFIED: layout looks right there, but it isn't a browser |
| V-008 | A real browser, on a computer or a phone; printing; a barcode scanner | None | NOT VERIFIED |
| V-009 | HTTPS, running behind a host, many people at once | None | NOT VERIFIED |
| V-010 | The saved copy, in an empty folder with an empty database, following README | `npm ci`, `db:migrate`, `manager:create`, `typecheck`, `build`, `start`, first sign-in, then V-002 and V-003 again | First run FAILED at `typecheck`: page types didn't exist before a first build (fixed in C-002). Second run VERIFIED: 79 of 79 and 142 of 142 passed, and the first sign-in asked for a new password |
| V-011 | First account: wrong code, guessing, two people at once, after an account exists, no code set | `npm test` | VERIFIED, 85 of 85 passed, 6 of them new |
| V-012 | Pages over HTTP, with `/setup`, `/brain`, `/db` and `/.env.local` answering 404 | `npm run build && npm run test:http` | VERIFIED, 143 of 143 passed |
| V-013 | Nothing private in the public copy | Searched every file for names, emails, phone numbers, keys, section numbers and wording from the school's documents | VERIFIED |
| V-014 | Rules and pages on PostgreSQL 10.22, with the app's few rights | `TEST_DATABASE_URL=... npm test` and `npm run test:http` | First run FAILED: ids were not in the form the checks expect, and a column name is a reserved word there. After the fixes VERIFIED: 86 passed and 1 skipped (Better Auth's tool can't read version 10), and 143 of 143 |
| V-015 | The same rules on PostgreSQL 16 | `npm test` | VERIFIED, 87 of 87 passed |
| V-016 | The same rules through a local copy of the database API, in front of version 10 | `npm test` with `ALFFY_DB_URL` set and Vercel's identity stood in for | VERIFIED, 86 passed and 1 skipped |
| V-017 | The live API from Vercel | None yet | NOT VERIFIED |
| V-018 | The live site before the database API listed this project | Opened the site in a browser | VERIFIED: every page stayed shut |
| V-019 | The API's final client, on PostgreSQL 16 and 10 | `npm test`, `npm run build && npm run test:http` | VERIFIED, 87 of 87 and 143 of 143 |
| V-020 | The live site after the merge, commit f53cff2 | Opened it in a real browser (Chromium) at computer width and 500 px wide | PARTIALLY VERIFIED: sign-in page and `/setup` open and look right, a page without signing in goes to sign-in, `/brain` is not found, no errors in the log. No account has been made there, so signing in and saving on the live site are NOT VERIFIED |
