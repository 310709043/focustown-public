# AGENTS.md

Instructions for any AI coding agent (Muse Code, Codex, Claude Code, …) working in this repository.

## Read these first

1. **`CLAUDE.md`** is the single source of truth for how LowBatteryTown works and the product rules. Read it in full before changing anything. Where this file and `CLAUDE.md` ever differ, `CLAUDE.md` wins.
2. **`docs/handover-ai-agent.md`**: which accounts and services exist, what an agent may and may not touch, and how work reaches production.
3. `docs/operations-lowbatterytown.md` (health checks, capacity, privacy, payments) and `edge/README.md` (the production API).

This file used to hold a separate, older copy of the project notes. It drifted (wrong Next.js version, a removed Taiwan-only crisis line, an AI resident that is now turned off), so it is now only a pointer. Do not copy project notes back into it.

## What is live

- Website `https://www.lowbatterytown.com`: `frontend/` (Next.js 16 on Cloudflare via OpenNext).
- Chat API `https://api.lowbatterytown.com`: `edge/` (Cloudflare Worker + Durable Object + D1).
- `backend/` (FastAPI) is **not deployed**; keep LowBatteryTown behaviour in step with `edge/` as `CLAUDE.md` describes.
- Repository `310709043/focustown-public`, default branch `develop`. The private `310709043/focustown` is an old copy: nothing deploys from it.

## How to work

- **A merge into `develop` deploys to production automatically** (`deploy-cloudflare-web.yml` for the website, `edge.yml` for the API, including remote D1 migrations). Never push to `develop` directly. Work on a branch, open a pull request, and merge only after the checks pass **and the owner has said to merge** (「合併」). Never switch off branch protection or required checks.
- An agent may hold full GitHub and Cloudflare (`wrangler login`) access; `docs/handover-ai-agent.md` lists what that covers. Production changes still go through `develop`: never `wrangler deploy` a branch by hand. The one exception is an emergency `wrangler rollback` to the previous version when the site or API is down; tell the owner at once and fix forward through a pull request.
- Nothing destructive without the owner's explicit request: no deleting Workers, D1 databases or tables, DNS records or the repository, and no remote `wrangler d1 execute` that writes. Schema changes go through `edge/migrations/` and `edge.yml`.
- Run the checks in `CLAUDE.md` for what you touched (frontend: `pnpm typecheck && pnpm lint`, `npx vitest run tests/unit/lib/lbt tests/unit/components/lbt`; edge: `cd edge && pnpm test`) and say in the pull request which ones you ran and their result.
- Never commit secrets, and never ask the owner to paste a token, password or key into a chat. Secrets live in GitHub Actions secrets, the `social` environment and `wrangler secret`; the owner sets them.
- Do not read, export or summarise users' chats, reports (`lbt_reports`) or feedback (`lbt_feedback`), and do not request the admin token (`ADMIN_TOKEN`). Production D1 queries are limited to counts and `lbt_daily_stats`.
- The owner reads Traditional Chinese and is not an engineer: explain results in plain words.

## Product rules you must not break (details in `CLAUDE.md`)

- Real people only. No fake users, no invented or inflated counts (home shows counts only from 20 people up). The internal scripted partner stays an internal test fixture, labelled 模擬對象, never public.
- AI is never presented as, or mixed into matching as, a real person. The AI resident is turned off (`LBT_JOJO_ENABLED` is `"false"`); turning it back on needs the owner and the FAQ/privacy updates `CLAUDE.md` lists.
- 18+ only (self-declared, enforced server-side). Anonymous, no sign-up.
- The crisis resource stays visible in the chat aside and the report dialog, and stays universal: `findahelpline.com` and "your local emergency number". Do not add country-specific hotlines.
- User text is rendered as React text only, never through `dangerouslySetInnerHTML`.
- Paid looks, the koi pond and 替小鎮點燈 support stay truthful: no invented sales or supporter numbers, no payment data collected on the site, support never promises extra benefits.
- Guide articles stay truthful and keep `findahelpline.com` and 18+ in view.
