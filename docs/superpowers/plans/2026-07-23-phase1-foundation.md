# Phase 1 Foundation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stand up the repo skeleton, env/guard config, Postgres schema, local-disk storage adapter, and machine-parity doctor script that every later phase of `BUILD_PLAN.md` builds on.

**Architecture:** A single Next.js (App Router, TypeScript) project. Business logic lives in framework-agnostic `src/*` modules (`config`, `db`, `storage`) that the web layer and, later, a worker process both import. No code here talks to a real platform or R2 yet — this plan only produces the foundation Phase 1's later work (ffmpeg pipeline, queue, CRUD, UI) sits on top of.

**Tech Stack:** TypeScript, Next.js (App Router), Drizzle ORM (`drizzle-orm/postgres-js`), `postgres` driver, `zod` for env validation, `vitest` for tests, npm as package manager, local Postgres (no Docker).

## Global Constraints

- Language is TypeScript end to end (`BUILD_PLAN.md` — Decisions Locked In).
- Database is Postgres, local, single source of truth — no second database (Decisions Locked In).
- No Redis, no containers/Docker, no microservices (Decisions Locked In — Explicitly Deferred).
- Package manager is npm (per user decision 2026-07-23).
- Web layer is Next.js App Router (per user decision 2026-07-23).
- `src/config/guards.ts` must exist and be imported before anything else — real platform/storage credentials must never bind outside the designated production server (`BUILD_PLAN.md` — Directory Structure, Core Interfaces).
- Node version is pinned via `.nvmrc` and checked by `scripts/doctor.sh` so both dev machines stay in parity (`BUILD_PLAN.md` — Directory Structure, Dev workflow).

---

## File Structure

```
wvs-marketing-bot/
├── .nvmrc
├── .env.example
├── .gitignore
├── package.json
├── tsconfig.json
├── next.config.ts
├── vitest.config.ts
├── drizzle.config.ts
├── README.md                     # dev setup, extended by this plan
├── data/assets/                  # gitignored — local asset storage root
├── migrations/                   # drizzle-kit generated SQL
├── scripts/
│   └── doctor.sh
└── src/
    ├── config/
    │   ├── env.ts
    │   ├── env.test.ts
    │   ├── guards.ts
    │   └── guards.test.ts
    ├── db/
    │   ├── schema.ts
    │   ├── client.ts
    │   └── migrate.ts
    ├── storage/
    │   ├── StorageAdapter.ts
    │   ├── LocalDiskStorage.ts
    │   └── LocalDiskStorage.test.ts
    └── app/
        ├── layout.tsx
        └── page.tsx               # placeholder — real UI comes in a later plan
```

---

### Task 1: Project scaffold

**Files:**
- Create: `package.json`, `tsconfig.json`, `next.config.ts`, `.nvmrc`, `.gitignore`, `.env.example`, `README.md`
- Create: `vitest.config.ts`
- Create: `src/app/layout.tsx`, `src/app/page.tsx` (from `create-next-app`)

**Interfaces:**
- Produces: npm scripts `dev`, `build`, `start`, `test`, `lint` that every later task assumes exist.

- [ ] **Step 1: Scaffold Next.js non-interactively**

```bash
npx --yes create-next-app@latest . \
  --typescript --eslint --app --src-dir \
  --import-alias "@/*" --no-tailwind --use-npm --yes
```

Expected: `package.json`, `tsconfig.json`, `next.config.ts`, `src/app/layout.tsx`, `src/app/page.tsx`, `.gitignore` created; exits 0.

- [ ] **Step 2: Pin the Node version**

Write `.nvmrc`:

```
22.2.0
```

- [ ] **Step 3: Add `.env.example`**

```bash
# Copy to .env.local and fill in for local dev.
NODE_ENV=development
DATABASE_URL=postgresql://localhost:5432/wvs_marketing_dev
ASSET_STORAGE_DIR=./data/assets
ASSET_PUBLIC_BASE_URL=http://localhost:3000/assets
```

- [ ] **Step 4: Extend `.gitignore`**

Append (create if `create-next-app` didn't cover these):

```
.env.local
/data/
```

- [ ] **Step 5: Install test tooling**

```bash
npm install -D vitest @vitejs/plugin-react
```

Write `vitest.config.ts`:

```ts
import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
```

Add to `package.json` `scripts`:

```json
"test": "vitest run",
"test:watch": "vitest"
```

- [ ] **Step 6: Run the test script with no tests present**

Run: `npm test`
Expected: vitest reports "No test files found" and exits non-zero — expected at this point, later tasks add tests.

- [ ] **Step 7: Write a starter `README.md`**

```markdown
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
```

- [ ] **Step 8: Commit**

```bash
git add -A
git commit -m "chore: scaffold Next.js project with vitest"
```

---

### Task 2: `env.ts` and `guards.ts`

**Files:**
- Create: `src/config/env.ts`, `src/config/env.test.ts`
- Create: `src/config/guards.ts`, `src/config/guards.test.ts`

**Interfaces:**
- Produces: `env: Env` (parsed, validated `process.env`) — every later task that reads config imports this instead of touching `process.env` directly.
- Produces: `assertMockPlatformsOutsideProduction(overrides?: { nodeEnv?: string; isProductionServer?: string }): void` — throws if `NODE_ENV=production` without the production-server flag set. Later phases call this before binding any real `PlatformAdapter`/R2 `StorageAdapter`.

- [ ] **Step 1: Install zod**

```bash
npm install zod
```

- [ ] **Step 2: Write the failing test for `env.ts`**

`src/config/env.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

describe("parseEnv", () => {
  it("parses valid env vars with defaults applied", () => {
    const env = parseEnv({
      DATABASE_URL: "postgresql://localhost:5432/wvs_marketing_dev",
    });

    expect(env.NODE_ENV).toBe("development");
    expect(env.DATABASE_URL).toBe("postgresql://localhost:5432/wvs_marketing_dev");
    expect(env.ASSET_STORAGE_DIR).toBe("./data/assets");
  });

  it("throws when DATABASE_URL is missing", () => {
    expect(() => parseEnv({})).toThrow();
  });

  it("throws when DATABASE_URL is not a valid URL", () => {
    expect(() => parseEnv({ DATABASE_URL: "not-a-url" })).toThrow();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/config/env.test.ts`
Expected: FAIL — `./env` has no export `parseEnv` (module doesn't exist yet).

- [ ] **Step 4: Implement `env.ts`**

```ts
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  DATABASE_URL: z.string().url(),
  ASSET_STORAGE_DIR: z.string().default("./data/assets"),
  ASSET_PUBLIC_BASE_URL: z.string().default("http://localhost:3000/assets"),
});

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv | Record<string, string | undefined>): Env {
  return envSchema.parse(source);
}

export const env: Env = parseEnv(process.env);
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/config/env.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 6: Write the failing test for `guards.ts`**

`src/config/guards.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { assertMockPlatformsOutsideProduction } from "./guards";

describe("assertMockPlatformsOutsideProduction", () => {
  it("does not throw in development", () => {
    expect(() =>
      assertMockPlatformsOutsideProduction({ nodeEnv: "development" })
    ).not.toThrow();
  });

  it("does not throw in production when the production-server flag is set", () => {
    expect(() =>
      assertMockPlatformsOutsideProduction({ nodeEnv: "production", isProductionServer: "true" })
    ).not.toThrow();
  });

  it("throws in production when the production-server flag is missing", () => {
    expect(() =>
      assertMockPlatformsOutsideProduction({ nodeEnv: "production", isProductionServer: undefined })
    ).toThrow(/WVS_IS_PRODUCTION_SERVER/);
  });
});
```

- [ ] **Step 7: Run the test to verify it fails**

Run: `npx vitest run src/config/guards.test.ts`
Expected: FAIL — `./guards` has no export `assertMockPlatformsOutsideProduction`.

- [ ] **Step 8: Implement `guards.ts`**

```ts
const PRODUCTION_SERVER_FLAG = "WVS_IS_PRODUCTION_SERVER";

export function assertMockPlatformsOutsideProduction(
  overrides: { nodeEnv?: string; isProductionServer?: string } = {}
): void {
  const nodeEnv = overrides.nodeEnv ?? process.env.NODE_ENV ?? "development";
  const isProductionServer =
    overrides.isProductionServer ?? process.env[PRODUCTION_SERVER_FLAG];

  if (nodeEnv === "production" && isProductionServer !== "true") {
    throw new Error(
      `NODE_ENV=production but ${PRODUCTION_SERVER_FLAG} is not set to "true". ` +
        "Real platform adapters and R2 storage must only bind on the designated " +
        "production server. Every other machine must stay on MockAdapter / LocalDiskStorage."
    );
  }
}
```

- [ ] **Step 9: Run the test to verify it passes**

Run: `npx vitest run src/config/guards.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 10: Commit**

```bash
git add src/config package.json package-lock.json
git commit -m "feat: add validated env config and production-adapter guard"
```

---

### Task 3: Postgres schema, client, and first migration

**Files:**
- Create: `drizzle.config.ts`
- Create: `src/db/schema.ts`, `src/db/client.ts`, `src/db/migrate.ts`
- Create: `migrations/` (generated)
- Modify: `package.json` (add `db:generate`, `db:migrate` scripts)

**Interfaces:**
- Consumes: `env` from `src/config/env.ts` (Task 2).
- Produces: `db` (Drizzle instance) from `src/db/client.ts`, and table exports (`assets`, `assetVariants`, `contentItems`, `platformVariants`, `channels`, `scheduledPosts`, `publishAttempts`) from `src/db/schema.ts` — every later task touching the database imports from here.

- [ ] **Step 1: Install Drizzle and Postgres driver**

```bash
npm install drizzle-orm postgres
npm install -D drizzle-kit
```

- [ ] **Step 2: If Postgres isn't installed/running locally yet, set it up**

```bash
brew install postgresql@16
brew services start postgresql@16
createdb wvs_marketing_dev
```

Expected: `psql wvs_marketing_dev -c '\dt'` connects and reports no relations yet.

- [ ] **Step 3: Write `src/db/schema.ts`**

```ts
import {
  pgTable,
  pgEnum,
  uuid,
  text,
  integer,
  numeric,
  timestamp,
  jsonb,
} from "drizzle-orm/pg-core";

export const aspectEnum = pgEnum("aspect", ["16:9", "9:16", "1:1"]);
export const pillarEnum = pgEnum("pillar", [
  "job_walkthrough",
  "client_result",
  "behind_the_scenes",
  "educational",
]);
export const platformEnum = pgEnum("platform", [
  "instagram",
  "facebook",
  "youtube",
  "threads",
  "pinterest",
  "linkedin",
  "tiktok",
]);
export const channelStatusEnum = pgEnum("channel_status", ["active", "needs_reauth"]);
export const scheduledPostStatusEnum = pgEnum("scheduled_post_status", [
  "pending",
  "publishing",
  "published",
  "failed",
  "cancelled",
]);

export const assets = pgTable("assets", {
  id: uuid("id").primaryKey().defaultRandom(),
  originalPath: text("original_path").notNull(),
  durationS: numeric("duration_s"),
  sourceWidth: integer("source_width"),
  sourceHeight: integer("source_height"),
  checksum: text("checksum").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const assetVariants = pgTable("asset_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id),
  aspect: aspectEnum("aspect").notNull(),
  width: integer("width").notNull(),
  height: integer("height").notNull(),
  localPath: text("local_path").notNull(),
  r2Key: text("r2_key"),
  bytes: integer("bytes").notNull(),
  codec: text("codec").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const contentItems = pgTable("content_items", {
  id: uuid("id").primaryKey().defaultRandom(),
  title: text("title").notNull(),
  baseCopy: text("base_copy").notNull(),
  linkUrl: text("link_url"),
  cta: text("cta"),
  pillar: pillarEnum("pillar").notNull(),
  clientId: uuid("client_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const platformVariants = pgTable("platform_variants", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentItemId: uuid("content_item_id")
    .notNull()
    .references(() => contentItems.id),
  platform: platformEnum("platform").notNull(),
  captionOverride: text("caption_override"),
  hashtags: text("hashtags"),
  assetVariantId: uuid("asset_variant_id")
    .notNull()
    .references(() => assetVariants.id),
  platformMeta: jsonb("platform_meta"),
});

export const channels = pgTable("channels", {
  id: uuid("id").primaryKey().defaultRandom(),
  platform: platformEnum("platform").notNull(),
  accountName: text("account_name").notNull(),
  externalAccountId: text("external_account_id").notNull(),
  accessToken: text("access_token").notNull(),
  refreshToken: text("refresh_token"),
  tokenExpiresAt: timestamp("token_expires_at", { withTimezone: true }),
  status: channelStatusEnum("status").notNull().default("active"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const scheduledPosts = pgTable("scheduled_posts", {
  id: uuid("id").primaryKey().defaultRandom(),
  contentItemId: uuid("content_item_id")
    .notNull()
    .references(() => contentItems.id),
  channelId: uuid("channel_id")
    .notNull()
    .references(() => channels.id),
  scheduledFor: timestamp("scheduled_for", { withTimezone: true }).notNull(),
  status: scheduledPostStatusEnum("status").notNull().default("pending"),
  externalPostId: text("external_post_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export const publishAttempts = pgTable("publish_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  scheduledPostId: uuid("scheduled_post_id")
    .notNull()
    .references(() => scheduledPosts.id),
  attemptNumber: integer("attempt_number").notNull(),
  requestSummary: text("request_summary"),
  responseBody: text("response_body"),
  error: text("error"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});
```

- [ ] **Step 4: Write `src/db/client.ts`**

```ts
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/config/env";
import * as schema from "./schema";

const queryClient = postgres(env.DATABASE_URL);

export const db = drizzle(queryClient, { schema });
```

- [ ] **Step 5: Write `drizzle.config.ts`**

```ts
import { defineConfig } from "drizzle-kit";
import { env } from "./src/config/env";

export default defineConfig({
  schema: "./src/db/schema.ts",
  out: "./migrations",
  dialect: "postgresql",
  dbCredentials: {
    url: env.DATABASE_URL,
  },
});
```

- [ ] **Step 6: Write `src/db/migrate.ts`**

```ts
import { migrate } from "drizzle-orm/postgres-js/migrator";
import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { env } from "@/config/env";

async function main() {
  const migrationClient = postgres(env.DATABASE_URL, { max: 1 });
  await migrate(drizzle(migrationClient), { migrationsFolder: "./migrations" });
  await migrationClient.end();
  console.log("Migrations applied.");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
```

- [ ] **Step 7: Add npm scripts**

In `package.json` `scripts`:

```json
"db:generate": "drizzle-kit generate",
"db:migrate": "tsx src/db/migrate.ts"
```

```bash
npm install -D tsx
```

- [ ] **Step 8: Generate and apply the first migration**

```bash
npm run db:generate
npm run db:migrate
```

Expected: `migrations/0000_*.sql` created; `db:migrate` prints "Migrations applied." with no errors.

- [ ] **Step 9: Verify the schema landed**

```bash
psql wvs_marketing_dev -c '\dt'
```

Expected: lists `assets`, `asset_variants`, `content_items`, `platform_variants`, `channels`, `scheduled_posts`, `publish_attempts`.

- [ ] **Step 10: Commit**

```bash
git add drizzle.config.ts migrations src/db package.json package-lock.json
git commit -m "feat: add Drizzle schema, client, and first migration"
```

---

### Task 4: `scripts/doctor.sh`

**Files:**
- Create: `scripts/doctor.sh` (executable)

**Interfaces:**
- Consumes: `.nvmrc` (Task 1), `DATABASE_URL` env var (Task 2's `.env.example` shape).
- Produces: exit code 0 when node/ffmpeg/psql versions and `DATABASE_URL` are all present and match, non-zero otherwise. Both dev machines and CI (later) run this before anything else.

- [ ] **Step 1: Write `scripts/doctor.sh`**

```bash
#!/usr/bin/env bash
set -uo pipefail

fail=0

check_ok() { echo "OK    $1"; }
check_fail() { echo "FAIL  $1"; fail=1; }

# Node version must match .nvmrc exactly.
if [ -f .nvmrc ]; then
  want_node="v$(cat .nvmrc)"
  have_node="$(node -v 2>/dev/null || echo missing)"
  if [ "$have_node" = "$want_node" ]; then
    check_ok "node $have_node"
  else
    check_fail "node: have '$have_node', want '$want_node' (run: nvm use)"
  fi
else
  check_fail "node: .nvmrc not found"
fi

# ffmpeg must be on PATH.
if command -v ffmpeg >/dev/null 2>&1; then
  check_ok "ffmpeg $(ffmpeg -version | head -n1 | awk '{print $3}')"
else
  check_fail "ffmpeg: not installed (brew install ffmpeg)"
fi

# psql must be on PATH.
if command -v psql >/dev/null 2>&1; then
  check_ok "psql $(psql --version | awk '{print $3}')"
else
  check_fail "psql: not installed (brew install postgresql@16)"
fi

# DATABASE_URL must be set, either in the environment or in .env.local.
db_url="${DATABASE_URL:-}"
if [ -z "$db_url" ] && [ -f .env.local ]; then
  db_url="$(grep -E '^DATABASE_URL=' .env.local | cut -d= -f2-)"
fi
if [ -n "$db_url" ]; then
  check_ok "DATABASE_URL set"
else
  check_fail "DATABASE_URL: not set (copy .env.example to .env.local and fill it in)"
fi

exit $fail
```

- [ ] **Step 2: Make it executable**

```bash
chmod +x scripts/doctor.sh
```

- [ ] **Step 3: Run it and confirm it reports real state**

Run: `./scripts/doctor.sh`
Expected: prints one `OK`/`FAIL` line per check; exits non-zero on this machine until ffmpeg and Postgres are installed (Task 3, Step 2 covers Postgres; ffmpeg is installed in the next plan). That's expected — the script's job is to report truthfully, not to pass unconditionally.

- [ ] **Step 4: Commit**

```bash
git add scripts/doctor.sh
git commit -m "feat: add doctor.sh for cross-machine version parity checks"
```

---

### Task 5: `StorageAdapter` interface and `LocalDiskStorage`

**Files:**
- Create: `src/storage/StorageAdapter.ts`
- Create: `src/storage/LocalDiskStorage.ts`, `src/storage/LocalDiskStorage.test.ts`

**Interfaces:**
- Produces: `StorageAdapter` interface (`put`, `getPublicUrl`, `delete`, `exists`) — the R2 implementation in Phase 2 implements the same interface; the asset-upload route in the next plan depends on `LocalDiskStorage` implementing it now.

- [ ] **Step 1: Write `src/storage/StorageAdapter.ts`**

```ts
export interface StorageAdapter {
  put(key: string, body: Buffer | NodeJS.ReadableStream, contentType: string): Promise<void>;
  getPublicUrl(key: string, ttlSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}
```

- [ ] **Step 2: Write the failing test for `LocalDiskStorage`**

`src/storage/LocalDiskStorage.test.ts`:

```ts
import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { LocalDiskStorage } from "./LocalDiskStorage";

describe("LocalDiskStorage", () => {
  let root: string;
  let storage: LocalDiskStorage;

  beforeEach(async () => {
    root = await mkdtemp(path.join(tmpdir(), "wvs-storage-"));
    storage = new LocalDiskStorage(root, "http://localhost:3000/assets");
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("writes a buffer and reads it back from disk", async () => {
    await storage.put("videos/a.mp4", Buffer.from("hello"), "video/mp4");
    const contents = await readFile(path.join(root, "videos/a.mp4"), "utf8");
    expect(contents).toBe("hello");
  });

  it("reports exists() correctly before and after put()", async () => {
    expect(await storage.exists("videos/b.mp4")).toBe(false);
    await storage.put("videos/b.mp4", Buffer.from("x"), "video/mp4");
    expect(await storage.exists("videos/b.mp4")).toBe(true);
  });

  it("builds a public URL from the configured base", async () => {
    const url = await storage.getPublicUrl("videos/c.mp4");
    expect(url).toBe("http://localhost:3000/assets/videos/c.mp4");
  });

  it("delete() removes the file and is idempotent", async () => {
    await storage.put("videos/d.mp4", Buffer.from("x"), "video/mp4");
    await storage.delete("videos/d.mp4");
    expect(await storage.exists("videos/d.mp4")).toBe(false);
    await expect(storage.delete("videos/d.mp4")).resolves.not.toThrow();
  });
});
```

- [ ] **Step 3: Run the test to verify it fails**

Run: `npx vitest run src/storage/LocalDiskStorage.test.ts`
Expected: FAIL — `./LocalDiskStorage` module doesn't exist yet.

- [ ] **Step 4: Implement `src/storage/LocalDiskStorage.ts`**

```ts
import { createWriteStream } from "node:fs";
import { access, mkdir, unlink } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import path from "node:path";
import type { StorageAdapter } from "./StorageAdapter";

export class LocalDiskStorage implements StorageAdapter {
  constructor(
    private readonly rootDir: string,
    private readonly publicBaseUrl: string
  ) {}

  private resolve(key: string): string {
    return path.join(this.rootDir, key);
  }

  async put(
    key: string,
    body: Buffer | NodeJS.ReadableStream,
    _contentType: string
  ): Promise<void> {
    const filePath = this.resolve(key);
    await mkdir(path.dirname(filePath), { recursive: true });
    const source = Buffer.isBuffer(body) ? Readable.from(body) : body;
    await pipeline(source, createWriteStream(filePath));
  }

  async getPublicUrl(key: string, _ttlSeconds?: number): Promise<string> {
    return `${this.publicBaseUrl}/${key}`;
  }

  async delete(key: string): Promise<void> {
    try {
      await unlink(this.resolve(key));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }

  async exists(key: string): Promise<boolean> {
    try {
      await access(this.resolve(key));
      return true;
    } catch {
      return false;
    }
  }
}
```

- [ ] **Step 5: Run the test to verify it passes**

Run: `npx vitest run src/storage/LocalDiskStorage.test.ts`
Expected: PASS (4 tests).

- [ ] **Step 6: Run the full test suite**

Run: `npm test`
Expected: all tests across `src/config` and `src/storage` pass.

- [ ] **Step 7: Commit**

```bash
git add src/storage
git commit -m "feat: add StorageAdapter interface and LocalDiskStorage implementation"
```

---

## Out of Scope (next plans)

- `media/specs.ts` + `media/ffmpeg.ts` variant generation, `queue/` (pg-boss), `generate-variants` job, worker entrypoint — needs ffmpeg installed; separate plan.
- Asset upload route, ContentItem/PlatformVariant CRUD, UI — separate plan, depends on this one.
- `scripts/backup.sh` / `restore-check.sh` — separate plan, needs R2 credentials.
- Phase 0 content strategy (pillars, cadence, platform picks) — business decision, not code.
