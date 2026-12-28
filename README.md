# Makindye SS Device Register

A register of learner devices and school equipment for Makindye Secondary School, following the school's own rules for devices. Next.js, PostgreSQL, Zod and Better Auth.

Read `brain/README.md` before changing anything.

## Start it
You need Node 22 or later and PostgreSQL 16.

```sh
npm ci
cp .env.example .env.local        # then fill in the values
npm run db:migrate
npm run build
npm start
```

Open http://localhost:3000/setup, enter the `SETUP_CODE` from `.env.local` and make the first account. That page closes for good once an account exists.

`npm run manager:create -- you@example.org "Your Name"` does the same from the command line.

**First jobs inside:** add the term and make it current, tick which classes may bring which device, record the school's decisions, add staff accounts, then import the learners.

## Try it with invented people
Use an empty database, and never the real one.

```sh
npm run demo:seed
```

It prints five sign-ins, one for each role.

## Check it
The tests need a second, empty database called `makss_devices_test`. They wipe it on every run, and sign in as a login with the few rights the live site has. Make that login once: `create role makss_app login password 'local-only';`. To use another address, set `TEST_DATABASE_URL`; its name must contain `test`.

```sh
npm run typecheck
npm test                          # the rules, against a real database
npm run build && npm run test:http   # the pages, over HTTP
```

## Back it up
Everything is in the one database, so one command saves it all:

```sh
pg_dump -Fc "$DATABASE_URL" -f register.dump
pg_restore --no-owner -d "$NEW_DATABASE_URL" register.dump
```

A backup holds children's names and parents' phone numbers. Keep it as carefully as the system itself.

## Live
Vercel runs the site from the `alffy` branch. It needs `ALFFY_DB_URL`, `BETTER_AUTH_URL` and `BETTER_AUTH_SECRET`, and `SETUP_CODE` until the first account is made. The tables are made on the hosting, by the login that owns them: `db/000_auth.sql`, `db/001_init.sql`, then `db/live/app-rights.sql`.
