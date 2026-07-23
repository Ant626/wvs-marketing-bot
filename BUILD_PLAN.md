# Wright Visual Studios — Platform Build Plan

Working document. Lives in the repo root alongside `README.md`.

`README.md` covers **how to work on this safely across two machines.**
This file covers **what to build and in what order.**

---

## Decisions Locked In

Recorded so they don't get re-litigated at 11pm.

| Decision | Choice | Why |
|---|---|---|
| Build vs. buy | Build | In-house ownership; possible future product for trades/agency clients |
| Hosting | Self-hosted on owned hardware | ffmpeg is CPU/IO heavy; free cloud tiers handle it worst |
| Language | TypeScript end to end | Existing strength; shared types between API and UI |
| Database | Postgres (local) | Single source of truth |
| Queue | pg-boss | Lives inside Postgres — no Redis, no second service |
| Object storage | Cloudflare R2, via the S3 SDK | Zero egress fees; S3-compatible means migration is a config change |
| Public ingress | Cloudflare Tunnel | Free HTTPS endpoint for OAuth callbacks, no port forwarding |
| Email sending | Resend or MailerLite (adapter) | Never build an ESP |
| Dev workflow | Option B — local dev on both machines, git as sync | See `README.md` |
| Multi-tenancy | **No.** Single tenant. | Revisit only if productizing; see Open Questions |

**Explicitly deferred:** AWS, containers, Kubernetes, microservices, Step Functions,
Redis, a second database. Migrate on symptoms, not ambition.

---

## Architecture in One Paragraph

A single Node/TypeScript process backed by Postgres. Content is uploaded once as an
**Asset**, and ffmpeg derives aspect-ratio variants. A **ContentItem** is the idea;
**PlatformVariants** are its per-platform renderings. A scheduler writes
**ScheduledPost** rows, pg-boss workers pick them up, and platform adapters publish
them. Every attempt is logged separately so retries never destroy history. Media
that platforms need to fetch by URL is pushed to R2, published, then deleted.

---

## Directory Structure

```
wvs-platform/
├── README.md                    # dev rules across machines — read first
├── BUILD_PLAN.md                # this file
├── .env.example
├── .nvmrc
├── drizzle.config.ts
├── fixtures/                    # gitignored — small test clips only
├── migrations/
├── scripts/
│   ├── doctor.sh                # version checks across machines
│   ├── backup.sh                # nightly pg_dump → R2
│   └── restore-check.sh         # monthly restore verification
└── src/
    ├── config/
    │   ├── guards.ts            # ← write this FIRST
    │   └── env.ts               # parsed + validated env (zod)
    ├── db/
    │   ├── schema.ts
    │   └── client.ts
    ├── media/
    │   ├── ffmpeg.ts            # variant generation
    │   └── specs.ts             # per-platform encode targets
    ├── storage/
    │   ├── StorageAdapter.ts    # interface
    │   └── R2Storage.ts         # impl (S3 SDK + custom endpoint)
    ├── queue/
    │   ├── JobQueue.ts          # interface
    │   ├── PgBossQueue.ts       # impl
    │   └── jobs/
    │       ├── generate-variants.ts
    │       ├── publish-post.ts
    │       ├── refresh-tokens.ts
    │       └── collect-metrics.ts
    ├── platforms/
    │   ├── PlatformAdapter.ts   # interface
    │   ├── MockAdapter.ts       # used by all dev machines
    │   ├── meta/
    │   ├── youtube/
    │   └── ...
    ├── email/
    │   ├── EmailSender.ts       # interface
    │   └── ResendSender.ts
    ├── web/                     # routes + UI
    └── index.ts                 # entry — imports guards.ts first
```

---

## Data Model

Sketch, not final. Refine in `src/db/schema.ts` with Drizzle.

```
Asset
  id, original_path, duration_s, source_width, source_height
  checksum, created_at
  → has many AssetVariant

AssetVariant
  id, asset_id, aspect ('16:9'|'9:16'|'1:1'), width, height
  local_path, r2_key (nullable — only while publishing)
  bytes, codec, created_at

ContentItem
  id, title, base_copy, link_url, cta
  pillar (enum), client_id (nullable), created_at
  → has many PlatformVariant

PlatformVariant
  id, content_item_id, platform
  caption_override (nullable), hashtags, asset_variant_id
  platform_meta (jsonb — YouTube title/description, etc.)

Channel
  id, platform, account_name, external_account_id
  access_token, refresh_token, token_expires_at
  status ('active'|'needs_reauth'), created_at

ScheduledPost
  id, content_item_id, channel_id, scheduled_for
  status ('pending'|'publishing'|'published'|'failed'|'cancelled')
  external_post_id (nullable), created_at

PublishAttempt
  id, scheduled_post_id, attempt_number
  request_summary, response_body, error, created_at
```

Email side, deliberately separate — shares almost nothing but content:

```
Subscriber   id, email, name, status, source, created_at
Segment      id, name, filter_definition (jsonb)
Campaign     id, subject, body_html, segment_id, sent_at, provider_id
```

**Design notes worth keeping:**
- `PublishAttempt` is separate from `ScheduledPost` so retries append rather than overwrite.
- `r2_key` is nullable and transient. Push → publish → delete. The 10GB free tier never fills.
- Tokens live in the database, which is why the nightly backup is non-negotiable.

---

## Core Interfaces

Write these before any implementation. They are what makes the eventual AWS
migration a weekend instead of a rewrite.

```ts
// src/storage/StorageAdapter.ts
export interface StorageAdapter {
  put(key: string, body: Buffer | NodeJS.ReadableStream, contentType: string): Promise<void>;
  getPublicUrl(key: string, ttlSeconds?: number): Promise<string>;
  delete(key: string): Promise<void>;
  exists(key: string): Promise<boolean>;
}

// src/queue/JobQueue.ts
export interface JobQueue {
  enqueue<T>(name: string, payload: T, opts?: { runAt?: Date; retryLimit?: number }): Promise<string>;
  work<T>(name: string, handler: (payload: T) => Promise<void>): Promise<void>;
  cancel(jobId: string): Promise<void>;
}

// src/platforms/PlatformAdapter.ts
export interface PublishInput {
  caption: string;
  mediaUrl: string;          // public URL — most platforms pull, not push
  meta?: Record<string, unknown>;
}

export interface PlatformAdapter {
  readonly platform: string;
  getAuthUrl(state: string): string;
  exchangeCode(code: string): Promise<TokenSet>;
  refreshToken(refresh: string): Promise<TokenSet>;
  publish(channel: Channel, input: PublishInput): Promise<{ externalId: string }>;
  getMetrics(channel: Channel, externalId: string): Promise<Metrics>;
}

// src/email/EmailSender.ts
export interface EmailSender {
  send(to: string[], subject: string, html: string): Promise<{ providerId: string }>;
  addSubscriber(email: string, meta?: Record<string, string>): Promise<void>;
}
```

Every dev machine binds `PlatformAdapter` to `MockAdapter`. Only the server binds
real implementations. Enforced in `guards.ts`.

---

## Build Order

### Phase 0 — Content system on paper (no code)

Building distribution before knowing what gets distributed is how these apps end up
empty. Do this first, in a document, not in the repo.

- [ ] Define 3–4 content pillars — e.g. job walkthroughs, client results, behind-the-scenes, educational
- [ ] Decide posting cadence per platform
- [ ] Write 10 real content items by hand, as a test of whether the model above fits
- [ ] Decide which platforms matter for real estate + trades in the Philly suburbs

### Phase 1 — Repository + manual publish

Target: usable in days. Kills most of the real friction with zero API integration.

- [ ] `src/config/guards.ts` and `env.ts` — **before anything else**
- [ ] Postgres + Drizzle, first migration
- [ ] `scripts/doctor.sh` — node/ffmpeg/psql version parity across machines
- [ ] Asset upload + checksum + local disk storage
- [ ] `media/specs.ts` — encode targets per aspect ratio
- [ ] ffmpeg variant generation (16:9, 9:16, 1:1, thumbnail)
- [ ] pg-boss wired up; `generate-variants` as the first job
- [ ] ContentItem + PlatformVariant CRUD
- [ ] UI: shows the right caption and the right crop, with a copy button and a download
- [ ] `scripts/backup.sh` → R2 nightly, plus `restore-check.sh`

**Exit criteria:** posting manually to every platform, but never hunting for a file
or rewriting a caption.

### Phase 2 — Meta end-to-end (Instagram + Facebook)

One integration, two platforms, and where trades/real estate audiences actually are.

- [ ] Cloudflare Tunnel with a stable hostname
- [ ] Meta app registration; IG Business account linked to a Facebook Page
- [ ] Submit for App Review for content publishing permissions — **start early, this gates everything**
- [ ] OAuth flow, run once on the server
- [ ] `refresh-tokens` scheduled job; `needs_reauth` status + alerting
- [ ] R2 push → publish → delete lifecycle
- [ ] Two-step container publish: create container, poll until processed, then publish
- [ ] `publish-post` job with retry/backoff, writing `PublishAttempt` rows
- [ ] Failure alerting — email or push to yourself, not just a log line

**Exit criteria:** OAuth, refresh, scheduling, retries, and alerting are genuinely
solid on one platform. Do not add a second until they are.

### Phase 3 — Email

Highest ROI per hour of build time in the whole project. A warm list of past clients
and local agents beats cold social reach by a wide margin.

- [ ] SPF/DKIM/DMARC on the sending domain — get this right or campaign one lands in spam
- [ ] `ResendSender` implementing `EmailSender`
- [ ] Subscriber import + unsubscribe handling (legally required, not optional)
- [ ] Segment definitions
- [ ] Campaign compose, reusing ContentItem copy
- [ ] Send + bounce/complaint handling

### Phase 4 — Additional adapters

Add in this order; each is one file behind the existing interface.

- [ ] YouTube — cleanest API of the group
- [ ] Threads
- [ ] Pinterest — underrated for visual real estate work
- [ ] LinkedIn — as access allows
- [ ] TikTok — as app audit allows

### Phase 5 — Metrics loop

What eventually makes this worth more than a $15/month SaaS.

- [ ] `collect-metrics` scheduled job per platform
- [ ] Store time series per post
- [ ] Report performance by pillar — which content actually converts

---

## Platform Access Constraints

The real constraint on this project, and the reason similar builds stall at 60%.
**Verify all of this against current docs before scoping — these terms shift.**

| Platform | Constraint |
|---|---|
| Meta (IG/FB) | IG Business account linked to an FB Page. App Review needed for publishing permissions. Two-step container flow: create → poll → publish. Budget real calendar time for review. |
| YouTube | Cleanest integration. But uploads cost ~1600 quota units against a 10,000/day default — roughly six uploads/day unless you request more. |
| LinkedIn | Personal profile posting is achievable. Company Page posting reliably needs partner-tier access not granted to small apps as a matter of course. Expect this to stay manual longer than you'd like. |
| TikTok | Content Posting API requires app audit. Pre-audit, you can only push to drafts/private. Plan for a human to hit publish. |
| X | Meaningful posting is behind a paid tier. For Philly-suburb real estate and trades, skip entirely. |

---

## Open Questions

Resolve before the phase noted.

1. **Productize or not?** (before Phase 1 schema is stable)
   Currently building single-tenant. If this is ever sold to the agencies and
   contractors you're already targeting, multi-tenancy is genuinely painful to
   retrofit. Decide consciously; single-tenant remains the right default.

2. **Client work in the same system?** (before Phase 1)
   `ContentItem.client_id` is nullable in the sketch above. Publishing on behalf of
   clients raises the reliability bar for the server box significantly — that's the
   trigger for moving the database off home hardware.

3. **Approval step?** (before Phase 2)
   Does a scheduled post need review before publishing, or is scheduling itself the
   approval? Affects `ScheduledPost.status`.

4. **Resend vs. MailerLite?** (before Phase 3)
   Resend is developer-oriented and cleaner to integrate. MailerLite is friendlier
   for template-driven marketing campaigns. Check current free tier limits on both.

---

## Migration Triggers

Not revenue thresholds — symptoms. Each is a good problem to have.

- **Compute → cloud:** ffmpeg jobs queue behind each other during working hours
- **Database → RDS:** reliability becomes client-facing (i.e. Open Question 2 resolved yes)
- **Storage → S3 + CDN:** media needs to stay hot rather than transient

Because storage speaks the S3 API, queue/storage/email sit behind interfaces, and
Postgres stays boring, each migration is a config change plus one new adapter.
