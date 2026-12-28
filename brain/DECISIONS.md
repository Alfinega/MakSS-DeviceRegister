# Decisions

| ID | Date | Decision | Why |
|---|---|---|---|
| D-001 | 28 Dec 2026 | One register holds two kinds: learner devices and school equipment | The Digital Manager looks after both. Same tag, lookup, incident and export for both |
| D-002 | 28 Dec 2026 | Phones, SIM cards, routers and headphones cannot be registered. They can only be logged as held items | The school doesn't allow them |
| D-003 | 28 Dec 2026 | Learners and parents have no accounts. They sign the paper agreement and staff enter the application | Learners have no phones at school; fewer children's accounts to protect; the school uses a signed form |
| D-004 | 28 Dec 2026 | Next.js, PostgreSQL, Zod and Better Auth, with plain parameterised SQL | Same required stack as the biodata system, so learners can be shared later |
| D-005 | 28 Dec 2026 | Every rule check and permission check sits in the services, not in the pages | One place to test; a new page cannot skip a rule |
| D-006 | 28 Dec 2026 | School decisions that are still open are settings that read "Not decided", with the behaviour used meanwhile shown beside each | The system must not quietly decide for the school |
| D-007 | 28 Dec 2026 | The audit log keeps who, what, when and which fields, never the personal values | A log that repeats children's details could not be cleaned when a learner leaves |
| D-008 | 28 Dec 2026 | Labels carry the tag and school name only, never the learner's name | A lost device should not tell a stranger which child it belongs to |
| D-009 | 28 Dec 2026 | exceljs was tried and dropped for write-excel-file and read-excel-file | npm audit reported high-severity problems in packages exceljs depends on; the replacements reported none |
| D-010 | 28 Dec 2026 | Sign-in is limited by our own counter in the database | Sign-in runs through a server action, and Better Auth's built-in limit only covers its web address handler |
| D-011 | 28 Dec 2026 | Tags read MSS-T0001: school, type letter, number | Short enough to read aloud and type; the number is never used twice |
| D-012 | 28 Dec 2026 | The Digital Manager and the Principal both can approve an application; only the Principal moves a level, closes a level 3 or 4 case or sets an exception | Serious steps should have one clear owner |
| D-013 | 28 Dec 2026 | A teacher sees a learner's name and class but never the parent's name or phone, and only their own cases and held items | Data Protection and Privacy Act: no more than the job needs |
| D-014 | 28 Dec 2026 | A page opened without permission goes to a plain "not open to you" page | An error page looks like a fault and fills the server log |
| D-015 | 28 Dec 2026 | Forms work with scripts switched off | Old phones and weak connections; it also lets the tests drive the real pages over HTTP |
| D-016 | 28 Dec 2026 | The first account is made at /setup with a one-time code that only the owner of the hosting account can read. The page doesn't exist without the code, or once any account exists | A stranger who finds the address must not be able to become the Digital Manager |
| D-017 | 28 Dec 2026 | This public copy leaves out section numbers and wording from the school's documents. A map from each rule to its section is kept outside the repo | The repo is public and those documents aren't. The numbers would also go stale when a document changes |
| D-018 | 28 Dec 2026 | The live database is PostgreSQL on the owner's cPanel, reached through the owner's shared database API. The API knows this app by the identity Vercel signs for the project, so no database password or API key is kept in Vercel | The owner asked for it, and there is no secret to leak |
| D-019 | 28 Dec 2026 | The app's own login can't make or change tables, or rewrite the activity log, the storage record or case notes (`db/live/app-rights.sql`). Tables are made on the hosting by the login that owns them. The tests run with those same rights | A mistake or break-in through the app can't rewrite history |
| D-020 | 28 Dec 2026 | The SQL runs on PostgreSQL 10 and later, and Better Auth's tables are a file, `db/000_auth.sql` | The hosting only has version 10, and Better Auth's migration tool fails there |
