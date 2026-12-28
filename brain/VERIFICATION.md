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
