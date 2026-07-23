# WVS Marketing Bot

See `BUILD_PLAN.md` for what this is and the build order.

## Prerequisites (both dev machines)

- Node `22.2.0` (use `nvm use`)
- Postgres 16, running locally, with a `wvs_marketing_dev` database
- ffmpeg on `PATH`

## Setup

1. `nvm use`
2. `npm install`
3. `cp .env.example .env.local` and fill in `DATABASE_URL`
4. `./scripts/doctor.sh` — must pass before continuing
5. `npm run db:migrate`
6. `npm run dev`

## Scripts

- `npm run dev` — Next.js dev server
- `npm test` — unit tests (vitest)
- `./scripts/doctor.sh` — checks node/ffmpeg/psql versions match across machines
- `npm run db:generate` — generate a Drizzle migration from `src/db/schema.ts`
- `npm run db:migrate` — apply pending migrations
