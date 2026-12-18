# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Focus Town — Pomodoro-based social focus app. Pixel-city UI, live leaderboards, partner matching, shared focus rooms with realtime chat. Frontend = Next.js 16 (App Router, Turbopack). Backend = FastAPI + SQLAlchemy 2 async. Postgres + Redis. The original 1318-line single-file UI prototype was the source of visual/interaction design; it has been removed from the working tree but is preserved in git history at `82880df:reference.html` (recover with `git show 82880df:reference.html > reference.html`).

## LowBatteryTown front door (current `/`)

The home route `/` is **LowBatteryTown**: a low-pressure anonymous 1:1 chat for people with a low "social battery". `/` pairs **real people** through the backend; `/demo` returns 404 on the public production build. The clearly labelled scripted partner is only an internal local/test fixture (`LBT_ENABLE_DEMO=1` for the disposable acceptance build). Owner requested public removal on 2026-11-03. Source of the design: the handoff prototype (deep-blue night town, street lamps, expressive animated battery, zh-Hant first).

Frontend (`frontend/`):

- `app/[locale]/page.tsx` (live) and `app/[locale]/demo/page.tsx` (demo) → `components/lbt/LbtApp.tsx`. Styles: `components/lbt/lbt.css`, scoped under `.lbt`, keyframes prefixed `lbt-`; it scrolls inside its own fixed container because `globals.css` pins `html, body` to `overflow: hidden`.
- `lib/lbt/sessionStore.ts` applies events from an `LbtTransport` port (`lib/lbt/transport.ts`) and sends intents. Adapters: `liveTransport.ts` (anonymous guest token + one WebSocket, heartbeat, reconnect, server-clock conversion) and `demoTransport.ts` (the script). The store holds ids and codes, never localised strings.
- Policies: `/policies/{privacy,terms,guidelines}` (`app/[locale]/policies/[slug]/page.tsx` → `components/lbt/PolicyPage.tsx`, copy under `lbt.policy`, facts such as retention days and the contact address in `lib/lbt/legal.ts`; contact overridable via `NEXT_PUBLIC_LBT_CONTACT_EMAIL`). Linked from the footer and the 18+ checkbox. Change the numbers there whenever the backend TTLs or `LBT_REPORT_RETENTION_DAYS` change.
- Feedback box (意見箱): footer button → `components/lbt/FeedbackModal.tsx` → `lib/lbt/feedback.ts` → `POST /api/v1/lbt/feedback` (anonymous, optional reply e-mail, honeypot `website`, 5/IP/hour). Stored in `lbt_feedback` (edge D1 migration 0002, backend migration 0033), listed under 意見箱 in the admin console, copied to the owner's Google Sheet via the Apps Script in `edge/scripts/feedback-sheet.gs` when `FEEDBACK_SHEET_URL` + `FEEDBACK_SHEET_TOKEN` are set, purged after `LBT_FEEDBACK_RETENTION_DAYS` (30, also `feedbackDays` in `lib/lbt/legal.ts`).
- SEO: `lib/lbt/site.ts` holds the canonical origin (`NEXT_PUBLIC_SITE_URL`, default `https://www.lowbatterytown.com`; the apex 301s to www) used by metadata, JSON-LD, `app/sitemap.ts` and `app/robots.ts`. Search title/description live in `lbt.meta`; keep them truthful (real people, 18+). Indexed: the home (WebApplication JSON-LD), `/guide` (FAQ, FAQPage JSON-LD), the guide articles `/guide/<slug>` (eleven so far, from `social-battery` to `chat-topics`, `feeling-down`, `lonely`, `talk-to-stranger-online`, `lonely-at-night`; hreflang `x-default` points at the English pages via `X_DEFAULT_LOCALE` in `lib/lbt/site.ts`, while the root path still follows the browser language; copy under `lbt.articles.items`, slugs and dates in `lib/lbt/articles.ts`, Article + BreadcrumbList JSON-LD; add one by adding both, plus its share image) and the policies; `/demo` and legacy pages are `noindex`, never robots-disallowed. Articles stay truthful and keep a crisis resource (`findahelpline.com`) and 18+ in view (`tests/unit/lib/lbt/articles.test.ts`). The guide and each article have their own share image `public/lbt/og/<locale>/<slug>.jpg` (`guideOgImage`, drawn by `scripts/og-images.mjs`; a unit test fails when one is missing); the home and policies use `public/brand/og-lbt.png`. The root layout sends the browser only `lbtClientMessages` (`lib/lbt/clientMessages.ts`: `lbt` without the articles, policy sections and guide answers, plus `errors`); the `(legacy)` layout re-provides the full messages for its pages. A client component that needs other copy must be added there.
- Copy: `messages/{zh-TW,en}/lbt.json` (namespace `lbt`). The product voice is casual "你" on purpose, unlike `docs/i18n/bilingual-seo-copywriting-guidelines.md` ("您").
- Town time: the home stage follows the visitor's local clock. `lib/lbt/townTime.ts` sets `<html data-lbt-time="dawn|day|dusk|night" data-lbt-week="weekday|weekend">` (dawn 05:00, day 06:30, dusk 17:00, night 19:00; Sat/Sun = weekend) from an inline boot script in `app/[locale]/layout.tsx` before first paint, and `LbtApp` re-applies it every minute. `components/lbt/Townscape.tsx` renders both streets (weekday city with a bus stop, weekend apartment lane with iron grilles and laundry; street lamp 07 in both; drawn in a 1200 × 310 box that the stage shows whole, low on the left under the hero copy, two tall towers in the middle, the right under the rooftop neon sign) and CSS under `.lbt-app` in `lbt.css` picks the street, palette, lit windows and each time's small motions, so server HTML is the same for everyone. Night: eleven twinkling stars, a shooting star now and then, a far plane's blinking light, a moon halo, windows that switch on/off or flicker like a TV (`lifeFor` in Townscape), moths at lamp 07 and the last bus (weekday). Dusk: a flock flies home, the low sun glows, windows come on, the commuter bus. Day: birds cross, clouds drift, the bus runs. Dawn: the last stars fade, two birds, windows wake. Day: the sun's pale halo breathes too. All slow and small. Below the desktop layout (narrower than 960px or shorter than 620px) the street is the stage's floor under the copy, edge to edge: the whole drawing, and on phones (≤610px) its middle, with the two towers and lamp 07; the sky details (clouds, stars, plane, birds, sky carriers) stay off on phones, which get the topic as one line instead. Under `prefers-reduced-motion` nothing moves, slides or flickers, but the in-place light changes stay (star twinkle, window lights on/off, lamp 07's glow, the sun's halo: the `:not(...)` list in the reduced-motion block of `lbt.css`), so the town never looks frozen; `globals.css`'s site-wide reduced-motion rule skips `.lbt` for that reason. Preview with `?time=day&week=weekend`. Night is the original look; the visual baseline pins `?time=night&week=weekday`. The dev CSP blocks the inline script (a harmless console error, the effect still applies it); production allows it.
- Street cat: a small calico lives on both streets (`components/lbt/StreetCat.tsx`, engine in `lib/lbt/streetCat/`: `poses.ts` and `acts.ts` are framework-free, `sim.ts` decides what it does next, `rig.ts` draws it in SVG). It walks most of the time with a four-beat gait whose planted paws never slide (two-bone IK), and stops to sit, groom, stretch, sniff, doze or chase a butterfly (a moth at night); after dark it keeps to lamp 07's light, and away from it shows only a dim shape and eye-shine. Clicking it makes it turn to the viewer and blink slowly; it is the only part of the street that takes clicks. It runs only while the street is on screen (an IntersectionObserver: any screen size, street scene, not the koi pond), stops with the tab, and under reduced motion sits still and only blinks. The layer is empty in the server HTML. Scale and the lamp's pool of light are constants in `sim.ts` (`CAT_SCALE`, `LAMP_POOL`); move `LAMP_POOL` if lamp 07 moves.
- Music: the home battery is the switch (`components/lbt/BatteryCharacter.tsx`, a real button; it sings with the loudness via `--amp`), three signal bars set the volume (`components/lbt/MusicControls.tsx`), and a header switch (always on desktop; on phones once started, taking the 贊助 pill's place). `lib/lbt/music.ts` is the Web Audio engine: two tracks in `public/audio/lbt/` take turns with a 2 s crossfade, day opens with Afternoon Curtains and night with Cold Windowpane. `lib/lbt/musicStore.ts` creates it on the first click only; nothing loads or plays before that, it pauses when the tab is hidden and never resumes by itself; only the volume step and the hint state are kept in localStorage. Add a track by adding a file and an entry in `MUSIC_TRACKS`.
- Attention cues: when the visitor is away (tab hidden or window unfocused), `components/lbt/useAttentionCues.ts` marks the tab title (有人來了 / 小鎮管理員邀請你聊聊 / （n）新訊息 / 對方想再聊 7 分鐘) and plays a soft synthesised chime from `lib/lbt/chime.ts` (two-note rise for an arrival or invitation, one bell for a message or extend request; at most one per 1.5 s). Nothing happens while they are looking; the title resets when they return. Sound unlocks on their first click. The 提示音 switch (`ChimeToggle`, on the waiting card and under the chat) is on by default and only an "off" is kept in localStorage; the title cue is always on. No system notifications (no permission prompt).
- Chat avatars: the battery family (`components/lbt/BatteryAvatar.tsx`, artwork in `lib/lbt/avatarArt.ts`, ten ids in `lib/lbt/avatars.ts`): the home battery with an accessory, always full and never in an energy colour, so it says nothing about energy, gender or age. The server picks the pair from the conversation id (`avatarPair`, identical in `edge/src/avatars.ts` and `backend lbt_rules.avatar_pair`, pinned by shared test vectors) and sends it as `avatar` on both `lbt.matched` profiles: two different avatars, the same for both people, stable across reconnects. The demo picks a random pair. Change the list or the hash in all three places.
- Fonts: `lib/lbtFonts.ts` (Latin only, self-hosted through `next/font/local` from `assets/fonts/` with their OFL licences, so builds never fetch Google Fonts), applied only to this surface; Chinese uses the system fonts (PingFang TC, Noto Sans CJK, Microsoft JhengHei), never a CJK webfont (Noto Sans TC was ~1 MB per visit). The legacy pixel fonts and Noto Sans TC (`lib/fonts.ts`) are declared only on the `(legacy)` layout's `.legacy-fonts` wrapper.
- Security headers: `lib/security/lbtRoutes.mjs` names the public LowBatteryTown pages; `middleware.ts` gives them the strict CSP from `lib/security/lbtCsp.ts` (chat API, own files, Cloudflare Web Analytics; no legacy jsDelivr/YouTube/ads/WASM) and `camera=()`; in production `cloudflare-worker.mjs` swaps `'unsafe-inline'` for a per-request nonce on those pages (`scripts/build-csp.mjs`).
- Analytics: Cloudflare Web Analytics (`components/analytics/CloudflareAnalytics.tsx`, cookieless), on when the repository variable `CF_BEACON_TOKEN` reaches the web deploy as `NEXT_PUBLIC_CF_BEACON_TOKEN`; and opt-in Google Analytics (`components/analytics/LbtAnalytics.tsx`, `lib/analytics/lbtPageViews.ts`): loaded only after the visitor agrees (choice in localStorage `lbt.analytics.consent`, Consent Mode defaults all denied), only when the repository variable `LBT_GA_ID` reaches the deploy as `NEXT_PUBLIC_LBT_GA_ID`; the CSP adds the Google tag origin only then. The privacy page describes both; keep them in step.
- Brand: the battery-"B" logo is `components/lbt/BrandMark.tsx` (inline SVG, header wordmark in Quicksand) and `public/brand/` (mark SVG, favicons, app/maskable icons, `og-lbt.png`); `public/logo*.png` and `og-image.png` are the legacy Focus Town art.

- Sky topics: a word crosses the home stage on whatever fits the hour (`components/lbt/SkyTopics.tsx`): a hot-air balloon at dawn, a plane banner by day, a kite at dusk, a rooftop neon sign at night; each pass brings the next word, and tapping one keeps it (`skyTopic` in the session store) so the chat offers it as an opener. Phones get one line under the subtitle (`SkyTopicLine`). Words come from `GET /api/v1/lbt/topics` (edge only, `edge/src/topics.ts`, D1 `lbt_topics`, migration 0004): yesterday's public Google search trends for Taiwan (daily cron, filtered for heavy words: deaths, violence, disasters, also via each trend's news headline), rewritten into a light, open question by Workers AI (`edge/src/topicIssues.ts`, binding `AI`, model `LBT_TOPICS_MODEL`; stored as `prompt`, migration 0005; Traditional-only, ≤28 chars, heavy and partisan answers dropped; plain keywords if the model fails), the owner's picks from /admin (words or whole questions up to 28 chars, e.g. an issue people discuss on Threads; there is no official Threads trends API and no scraping), topped up with the town's own questions (`IDEA_QUESTIONS`, identical in `edge/src/topics.ts` and `lib/lbt/skyTopics.ts`, a different few leading each day). Topics longer than 8 characters wrap onto two lines on the carriers (`.is-long`); a question opens the chat as it is (`chat.skyOpenerQuestion`), a keyword gets the frame (`chat.skyOpener`). Each topic is labelled by its source (`lbt.sky.kind.trend|pick|idea`); never call an idea or a pick a trend. The owner can hide any topic.
- Koi pond stage scene (paid extra, on sale from 2026-10-15): a device that redeemed an unlock code on `/[locale]/unlock` (noindex, linked from the stage while on sale; `components/lbt/UnlockForm.tsx`, `lib/lbt/unlocks.ts` keeps only the signed token and re-checks it once a day, so a revoked code drops the pond) gets a 街景 / 錦鯉池 switch in the stage's top line (`components/lbt/StageScene.tsx`, last choice remembered); everyone else keeps the street and never loads the pond (there is no free preview link). The pond (`components/lbt/KoiPond.tsx`, engine `lib/lbt/koiPond.mjs` adapted from the owner's 錦鯉池 prototype: WebGL water + 2D koi, tap to feed, drag to stir, a tray to add four varieties) loads lazily, fills the stage under the hero copy (light text with a soft shadow over a light left scrim, a light colour cast per town time; the tree shade is lifted from the prototype's .58 to .7 so the water stays bright; at night a crescent moon's reflection, matching the street's moon, sits in open water and breaks up with the ripples: `setNight`, driven by `data-lbt-time`), pauses while the tab is hidden, frees the GPU when switched off, keeps fish still under reduced motion, and is desktop-only like the street. Codes come from /admin (解鎖碼; edge `src/unlocks.ts`, D1 `lbt_unlock_codes`, migration 0006: SHA-256 only, 3 devices per code, revoke for refunds, 10 redeem tries/IP/hour); edge only. Keep it separate from 替小鎮點燈 support (which promises no extra benefits). The offer lives in `lib/lbt/pond.ts` (US$50 as a Buy Me a Coffee extra, code e-mailed by hand within 24 h, 3 devices, unused codes refundable within 7 days; the numbers reach the policies as `{pond*}` placeholders) and is on sale while `POND_PURCHASE_URL` is set (the extra's public page): the stage shows a locked 錦鯉池 chip linking to `/unlock` (`StageSceneOffer`), `/unlock` adds the buy link under the preview and facts (`PondOffer`, preview image `public/lbt/koi-pond-preview.webp`), and the terms section marked `"pond": true` and the privacy section marked `"paid": true` appear (`policySections` in `lib/lbt/legal.ts`); bump `LBT_LEGAL.effectiveDate` when launching. No external purchase link inside a Google Play build.
- Paid looks besides the pond (edge only for codes): 下雨的小鎮 (`components/lbt/RainScene.tsx`: an overcast veil and two depths of CSS rain over the stage, drops lit in lamp 07's beam, a wet road, its reflection and puddle ripples on the street layer; phones too) and four style packs 奶茶 / 薄荷汽水 / 櫻花 / 像素小鎮 that restyle every screen through `<html data-lbt-theme>` (token overrides at the end of `lbt.css`; night and dusk tint page, cards, chat sky and bubbles, day and dawn keep the readable light cards; each pack brings its decorations from `components/lbt/ThemeDecor.tsx`: petals, soda bubbles, lantern glows or pixel sparkles in the sky, and a tree, soda machine, bubble tea or arcade cabinet on the street and beside the chat bench, hidden on phones). Codes as for the pond, items `rain-town` and `style-*` (`UNLOCK_ITEMS` in `edge/src/unlocks.ts` and `lib/lbt/unlocks.ts`, which now keeps one token per redeemed code, so several looks live together; older single-token saves still load). `lib/lbt/looks.ts` holds the owned/switched-on logic (`effectiveLooks`; an owned look is on until switched off, choice in localStorage `lbt-looks`) and `useApplyLooks` in `LbtApp` sets the attribute; `components/lbt/LooksMenu.tsx` is the 外觀 switch (stage top line on desktop, under the hero copy on phones), shown only to owners or while on sale. The offer is in `lib/lbt/looksOffer.ts` (US$3 each, one Buy Me a Coffee extra where the buyer names the look, https://buymeacoffee.com/lowbatterytown/e/598282; on sale from 2026-11-19 while `LOOKS_PURCHASE_URL` is set; the 外觀 offer link shows in the desktop stage top line only, phones show the menu to owners only: `/unlock` then shows `LooksOffer` with previews from `public/lbt/looks/`, the terms show the `"looks": true` section and the privacy section marked `"paid"` covers every paid extra; bump `LBT_LEGAL.effectiveDate` when launching). Dev builds preview without owning: `?rain=1`, `?theme=milktea|mint|sakura|pixel`.
- Chat and end screens: the chat opens on a stage (`components/lbt/ChatStage.tsx`, scene `BenchScene.tsx`): the two batteries on a bench under street lamp 07, the ring round the lamp head is the time left (warm and pulsing in the last minute), 說聲晚安 top right, and both name tags beside the bench (a row under the stage when the card is narrower than 760px, a container query). Extending is plugging in (`PlugPanel.tsx`, 再坐 7 分鐘？ 你：插上 / 對方：還沒插): each side's cable goes into the lamp's socket, nothing can be unplugged, and only both plugs add 7 minutes (stars and a badge, then both cables come out for the next window). The stage batteries (`SceneBattery.tsx`, body and accessory from `sceneArt` in `lib/lbt/avatarArt.ts`) change face with the conversation, never with energy: the sender talks and the other reacts a beat later (laugh at 哈哈, happy at a reply, a look otherwise), the partner thinks while typing, a lone plug waits hopefully, the last minute is wistful (rules in `lib/lbt/chatFaces.ts`, timing in `components/lbt/useChatFaces.ts`, faces drawn by CSS from `data-x`). Town time recolours the whole chat through the `--chat-*` tokens in `lbt.css` and changes the copy with `ByTime` (這盞燈還會亮 / 長椅還能坐 …; by day the lamp is off, so the badge and hints talk about the bench). The aside holds the plug panel, the sky topic (用這個開場 / 換一個) and, pinned at its bottom so it never scrolls away, the crisis line, chime switch and report link; at ≤850px those join the column (plug panel above the composer, crisis line below it). The end greeting follows town time (早安 / 今天辛苦了 / 傍晚了 / night's original), with an SVG crescent at night. On phones (≤610px) the stage is 0.6 scale and the waiting and end cards sit at the top with a smaller lamp.
- Head counts: the home shows real counts only from `LIVE_COUNT_MIN` (20) people up (`TownCount`); the waiting screen shows no count at all, only that the town is finding someone (`waiting.searching`), how long they have waited, gentle stage hints at 30 s / 1 min / 3 min (`lib/lbt/waiting.ts`, `waiting.stage.*` / `waiting.longWait` — never a promised wait time or match) and today's sky topic to bring in as an opener. Never invent or inflate a count, and never claim the town is busy when it is not.
- Owner alerts (edge only, `edge/src/ownerAlert.ts`): a visitor unpaired for 20 s triggers one Telegram/Discord alert to the owner (battery, intent and wait only; at most one per 2 min; none while the companion console is on duty), so a companion can meet them at any hour. Secrets `TELEGRAM_BOT_TOKEN` + `TELEGRAM_CHAT_ID` and/or `DISCORD_WEBHOOK_URL`; setup in `edge/README.md`. FastAPI has no equivalent (it is not deployed).
- Uptime alerts (edge only, `edge/src/uptime.ts`): a `*/5 * * * *` cron checks the website and the chat Durable Object and sends the same Telegram/Discord channels one alert when a check fails, an hourly reminder while it stays down, and one on recovery (state in D1 `lbt_uptime`, migration 0008). It cannot see an outage of the Worker itself: an external monitor on `api.lowbatterytown.com/healthz` covers that.
- AI resident 「你家貓咪會後空翻嗎」 (edge only; **turned off** 2026-11-13 at the owner's request, `LBT_JOJO_ENABLED` is `"false"` in `edge/wrangler.jsonc`; the FAQ says chats are with real people and the privacy section is marked not currently offered, so update both before turning it back on): after `JOJO_WAIT_MS` (60 s) of waiting with nobody to pair, the waiting card offers an explicit invitation (`components/lbt/JojoInvitation.tsx`, copy `lbt.jojo.*`) that says it is an AI character and that replies come from Cloudflare Workers AI; the chat only starts on `jojo_start` with `consent: true`, and declining keeps the visitor waiting for a real person. In the chat the partner is always labelled 「AI 居民・成年女性角色」 with the `jojo.disclosure` line. Server side: `edge/src/jojo.ts` (persona, model call, output checks) and `edge/src/town.ts` (role `ai`, limits: one request in flight, 12 turns/min and 60/hour per visitor, 1,000 turns per UTC day, 4 AI chats per visitor per hour; never counted as a human conversation or in head counts). Details in `edge/README.md`. It must never be presented as, or mixed into matching as, a real person, and the privacy policy must keep naming Workers AI.
- Social posts (Instagram Reels / Threads): a post is a folder `social/posts/<date-slug>/` (media, caption files, `post.json`; `"status": "ready"` to send) published by `.github/workflows/social-post.yml` through Meta's APIs (`scripts/social/`, tests `node --test scripts/social/social.test.mjs`). Every publish waits for the owner's approval in the `social` environment (the script refuses to post without required reviewers); tokens live only in that environment's secrets; `published.json` stops a post going out twice. Captions follow the product rules (truthful, 18+) and the platform caps (IG 5 hashtags, Threads 500 characters and one topic tag). Setup: `docs/social-posting.md`.

Production backend: Cloudflare (`edge/`). LowBatteryTown is moving off AWS: the chat API runs as a Cloudflare Worker at `api.lowbatterytown.com` (one Durable Object holds every socket and all live state; reports in D1; daily purge cron). It is a port of the FastAPI code below with identical routes and frames, so the frontend is unchanged. Change behaviour in **both** places until the FastAPI version is retired, and keep `edge/test/` in step with `backend/tests/unit/test_lbt_*.py`. Details: `edge/README.md`.

Backend (`backend/`), separate from the Focus Town matching:

- Domain: `domain/models/lbt.py` (`LbtConversation` with mutual `request_extend`), `domain/services/lbt_rules.py` (input cleaning, `compatibility`/`pick_partner`, opening hours), `domain/services/lbt_service.py` (join → pair → relay → extend → leave/report, `sweep`, reconnect replay). Ports in `domain/repositories/lbt.py`.
- Adapters: `infrastructure/lbt/redis_store.py` (all live state in Redis with TTLs; pairing under a `SET NX` lock), `infrastructure/db/repositories/lbt_report_repo.py` + table `lbt_reports` (migration 0032).
- API: `api/v1/lbt/router.py` — `POST /lbt/guest` (anonymous token, `type: lbt_guest`, rejected by the user AuthProvider and vice versa), `GET /lbt/status` (real online/waiting counts, open flag), `POST /lbt/reports`, `WS /lbt/ws` (subprotocol `bearer.{token}`). Admin review: `GET /admin/lbt/reports`, `POST /admin/lbt/reports/{id}/status`.
- Worker job `lbt_sweep` (every `LBT_SWEEP_INTERVAL_SECONDS`): ends conversations past the grace period or whose partner has been gone for `LBT_OFFLINE_AFTER_SECONDS`, drops absent waiters, pairs whoever is left. Daily `lbt_report_purge` deletes reports older than `LBT_REPORT_RETENTION_DAYS` (180).
- Settings (`LBT_*` in `core/config.py`): `LBT_OPEN_HOURS` ("21:00-24:00" style, empty = always open; a bad value fails startup), `LBT_TIMEZONE`, session/grace/relax/offline seconds, rate limits for guest tokens, messages and reports.

The original Focus Town routes live in `app/[locale]/(legacy)/` (URLs unchanged); that group's layout carries the pixel-city chrome and sets `noindex`.

Product rules to keep (from the handoff — do not change without asking the owner):

- Traditional Chinese, mobile and desktop; anonymous, editable nickname, no sign-up. Beta is 18+ (self-declared checkbox, enforced server-side too).
- Three social batteries (快沒電了 / 還有一點 / 想說說話) tell the other person the reply pace; they are not identity or a score. Chat intent is chosen separately (隨意聊聊 / 有人聽我說 / 聽聽別人的故事).
- Every message names its sender; the chat shows both nicknames, batteries and intents. First window is 7 minutes, extended only when **both** press extend; leaving ("說聲晚安") is always possible.
- No fake people and no fake numbers. Never reuse the legacy `bot_reply_service` here. The internal test fixture remains labelled "模擬對象"; never expose it publicly or disguise it as a real person. Head counts are real or hidden (the prototype artifact counts people who have the page open).
- Reports end the chat, snapshot the transcript to `lbt_reports`, and block the pair for 24 h. Closed conversations and transcripts expire from Redis after 24 h. A **universal** crisis resource stays visible in the chat aside and the report dialog: the copy points to `findahelpline.com` (an international helpline finder) and "your local emergency number" rather than any country's hotline, so the product is safe to open worldwide. Do not reintroduce country-specific numbers (e.g. Taiwan's 1925 / 1995) into the shared copy.
- Support ("替小鎮點燈"): optional one-time support through the owner-approved Buy Me a Coffee page (`SUPPORT_PAGE_URL` in `lib/lbt/support.ts`, https://buymeacoffee.com/lowbatterytown). Each Power is US$5; quantity and the final total are chosen there. Disclose USD conversion, no automatic renewal, no extra chat benefits, independent creator operation, contact and the platform refund policy. Never collect payment data here, invent paid success or supporter counts, or show the old NT$60 / 150 / 300 tiers as live amounts. Entry points: the home support card, the header 贊助 pill on the non-home screens (waiting, chat, end — home keeps only the card, so support is not offered twice), and the end screen; it never opens by itself during a chat.
- User text is rendered as React text only; never put nickname or message content into `dangerouslySetInnerHTML`.

Checks for this surface: backend `pytest tests/unit/test_lbt_*.py` and `tests/integration/realtime/test_lbt_redis_store.py` (real Redis); frontend `npx vitest run tests/unit/lib/lbt tests/unit/components/lbt`; `e2e/lbt-flow.spec.ts` (demo, no backend); `PLAYWRIGHT_REAL_STACK=1 pnpm playwright test e2e/lbt-live.spec.ts` (two real browsers against the full stack; the database must be UTF-8).

Known gaps: the Cloudflare `/admin` console (`edge/src/adminPage.ts`, covered by `edge/test/admin.test.ts`) has the reports UI — list, transcripts, status, moderation (suspend/revoke) — and a maintenance-pause toggle (`POST /api/v1/admin/lbt/maintenance {paused}`; stored in the Durable Object, gates `openNow`/`pairWaiting`, surfaces as `open:false`); and a 30-day usage trend (`GET /api/v1/admin/lbt/trends`, `src/dailyStats.ts`) — aggregate daily funnel counters (enters, queue starts, matches split regular/companion, wait abandons with waited-time buckets, chats reaching 7 minutes, mutual extensions, rematches; counts only, no identity or content) are counted into `lbt_daily_stats` (edge migrations 0003 + 0009) via the Town `onFunnel` hook (edge only; FastAPI has no daily stats), reports/feedback per day derived from their tables at read time. The privacy page's usage-statistics paragraph describes these counters; keep them in step. No keyword filter (links, e-mails, @handles and phone numbers are masked server-side by `lbt_rules.mask_contacts`), no device-level bans beyond the 24 h pair block, legacy Focus Town pages and their dead components still in the tree, the old landing visual baseline is skipped until CI regenerates it.

## Common commands

Run everything (Docker, recommended):

```bash
cp .env.example .env
docker compose up --build -d
docker compose exec backend alembic upgrade head
docker compose exec backend python /app/../scripts/seed-dev-data.py   # optional seed
docker compose logs -f backend         # tail one service
docker compose ps                       # all 5 services should be healthy/running
```

Standalone (for hot-reload speed):

```bash
# backend (Python 3.12)
cd backend && pip install -e ".[dev]" && alembic upgrade head && uvicorn app.main:app --reload

# frontend (Node 22 + pnpm)
cd frontend && pnpm install && pnpm dev
```

Quality gates (mirror CI):

```bash
cd backend && ruff check . && pytest -q
cd frontend && pnpm typecheck && pnpm lint && pnpm build
```

Run a single backend test:

```bash
cd backend && pytest tests/unit/test_focus_session_service.py::test_complete_transition -q
```

Create a new Alembic migration after editing ORM models:

```bash
cd backend && alembic revision --autogenerate -m "add_xyz"
# review generated file under backend/alembic/versions/ before running upgrade
```

Regenerate the frontend's typed OpenAPI client (backend must be running on :8000):

```bash
./scripts/gen-api-types.sh   # writes frontend/lib/api/types.gen.ts
```

Open `http://localhost:8000/docs` for SwaggerUI, `http://localhost:3000` for the app.

## Architecture (the part that requires reading multiple files)

### Backend: ports & adapters (hexagonal), enforced by import direction

The backend is split into three layers with a one-way dependency rule:

```
api/v1/  ──depends on──>  domain/  <──depends on──  infrastructure/
   │                         │                            │
   HTTP DTOs              Protocols                   concrete adapters
   thin routers           services                    (SQLAlchemy, Redis,
                          strategies                   JWT, APScheduler,
                          events                       S3, SES, ...)
```

- **`app/domain/`** is pure business. It imports nothing from FastAPI or SQLAlchemy. It defines repository **Protocols** (`IUserRepo`, `IFocusSessionRepo`, ...), domain models (only for entities with behavior — `User`, `FocusSession`, `Match`), services (`FocusSessionService`, `MatchingService`, ...), strategies (`ICompatibilityStrategy` + `SimpleOverlapStrategy`), and event dataclasses.
- **`app/infrastructure/`** holds concrete adapters that implement those Protocols. Pattern: each port lives under its own subdir with a `base.py` (Protocol) and one or more impls. The pre-built swap points are:

  | Port | MVP impl | Future impl |
  |---|---|---|
  | `AuthProvider` | `LocalJWTProvider` | `CognitoProvider` (stub) |
  | `IFileStorage` | `LocalFSStorage` | `S3Storage` (stub) |
  | `INotificationService` | `LogNotifier` | `SESNotifier` / `SNSNotifier` |
  | `ISecretsProvider` | `EnvSecretsProvider` | `AWSSecretsManagerProvider` |
  | `IRealtimePublisher` | `RedisPubSubPublisher` | same (just point at managed Redis) |
  | `IJobScheduler` | `APSchedulerAdapter` | `EventBridgeAdapter` |
  | `IClock` / `IIdGenerator` | `SystemClock` / `UUID4Generator` | injected for testing |

- **`app/api/v1/`** has per-feature subpackages (`auth/`, `sessions/`, `notes/`, `matches/`, ...). Each has `router.py` + `schemas.py`. Routers stay thin: validate input, instantiate the service with concrete repos pulled from `app/core/deps.py`, return DTOs. The `_service(...)` helper inside each router is the only place that wires concrete adapters to the abstract service.

**When extending business logic**, work in `domain/services/` against Protocols. Never import `sqlalchemy` or `fastapi` inside `domain/`. Add a new repository method by editing the Protocol first, then the SQL impl in `infrastructure/db/repositories/`.

### Pragmatic dual-model exception

Not every entity gets a separate domain model. The rule used here:

- **Dual model (domain dataclass + ORM)**: `User`, `FocusSession`, `Match` — they carry behavior (`can_transition_to`, `remaining_seconds`, etc.) and benefit from being framework-free.
- **ORM-only (used directly as the entity)**: `Note`, `Achievement`, `ShopItem`, `UserAchievement` — pure CRUD. The repository returns a small dataclass record (`NoteRecord`, etc.) just to avoid leaking ORM objects across layers, but there's no behavior worth duplicating.

When adding new entities, ask "does it have non-trivial state transitions or invariants?" If no, follow the ORM-only pattern.

### Dependency injection flow

FastAPI's `Depends` is the wiring mechanism. Everything routes through **`backend/app/core/deps.py`**:

- `get_db` opens an `AsyncSession` per request, commits on success, rolls back on exception
- `get_auth_provider` dispatches on `settings.auth_provider` (env-driven) to pick `LocalJWTProvider` vs `CognitoProvider`
- `get_current_user_id` parses the `Authorization: Bearer ...` header through the chosen provider
- `get_ws_manager` returns a process-singleton `WSManager`
- `get_event_bus` returns the process-singleton in-memory `EventBus`

If you add a new port, expose a `getX` function in `deps.py` and a `XDep = Annotated[X, Depends(getX)]` alias. Routers should only touch the alias, never instantiate adapters directly.

### Realtime (WebSocket + Redis Pub/Sub)

`api/v1/ws/router.py:ws_connect` is the single WebSocket endpoint. Per process there are two things:

1. **`WSManager`** (`infrastructure/messaging/ws_manager.py`) — `dict[user_id, set[WebSocket]]`, only knows about sockets connected to *this* process.
2. **`RedisPubSubPublisher`** (`infrastructure/messaging/pubsub.py`) — subscribes to `user:{id}` + `room:{id}` channels and forwards published payloads into the local `WSManager`.

To deliver a message to a user from anywhere (e.g. from `MatchingService`), publish through `IRealtimePublisher.publish("user:abc", payload)`. **Do not** try to send through a `WebSocket` directly outside the router — only the connected process owns the socket. The redis-pub/sub bridge handles cross-process fan-out and lets us scale horizontally without sticky sessions becoming load-bearing.

### Event bus

`app/core/events.py:EventBus` is a synchronous async dispatcher. Domain services publish dataclass events (`SessionCompleted`, `MatchAccepted`, ...) and subscribers in `AchievementService` etc. react. This decouples cross-feature reactions without coupling services to each other. v2 swap path: Redis Streams or EventBridge — keep the subscriber signature `(event) -> Awaitable[None]` stable.

### Worker process

`backend/app/worker.py` is a separate container in `docker-compose.yml`. It runs `APSchedulerAdapter` jobs (60-second abandoned-session sweep at MVP). Long-running cron logic belongs here, **not** in FastAPI `BackgroundTasks` (which die with the request). To add a job, define a coroutine in `worker.py` and call `scheduler.schedule_interval(...)` or `schedule_cron(...)`.

### Consent, password reset, and rate limiting

`/signup` records consent (`terms_accepted_at`, `terms_version`, `marketing_opt_in`); the frontend sends `terms_version` from `frontend/lib/config/legal.ts:LEGAL.termsVersion` and the backend rejects on mismatch. Bump that constant whenever the legal pages change materially.

Password reset flow:

1. `/forgot-password` → `PasswordResetService.request_reset` generates a `secrets.token_urlsafe(32)` raw token, stores only `sha256(token)` in `password_reset_tokens`, invalidates any prior active token for the user, then dispatches via `INotificationService.send_email`. Endpoint always returns `{ok: true}` to prevent email enumeration.
2. `/reset-password` → service validates token (active, not expired, not consumed), enforces `validate_password_strength`, updates `users.password_hash`, marks token consumed (single-use).

`INotificationService` lives in `app/domain/notifications.py` (not `infrastructure/`) so domain services depend only on the port. To switch from `LogNotifier` to `SESNotifier`, change `get_notifier()` in `core/deps.py` — no service-layer changes.

Auth endpoints are rate-limited via `IRateLimiter` (Redis-backed in prod, `MemoryRateLimiter` for tests). Limits live in `api/v1/auth/router.py`; tune them there. The 429 response is wrapped in the standard `LowBatteryTownError` envelope.

`SecurityHeadersMiddleware` (`core/middleware/security_headers.py`) adds `X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy` to every API response; HSTS only fires when `APP_ENV=production`. The frontend CSP lives in `frontend/next.config.mjs` and reads `NEXT_PUBLIC_API_BASE_URL` to whitelist the backend in `connect-src`.

### Frontend: feature-scoped state + transport seams

- **State**: per-feature Zustand stores in `frontend/lib/state/` (`authStore`, `timerStore`, `sceneStore`, `matchStore`). Don't add one mega-store.
- **API transport**: `frontend/lib/api/client.ts` is the only place that touches `fetch`. It auto-attaches the bearer token from `tokenStore`, transparently retries once with a refreshed token on 401, normalizes error shape into `ApiError`. Endpoint wrappers live in `lib/api/endpoints.ts` and consume **generated** types from `lib/api/types.gen.ts`.
- **WebSocket transport**: `lib/ws/client.ts` is a singleton with exponential-backoff reconnect. Components subscribe via `useRealtime((msg) => {...})` — they never touch `WebSocket` directly.
- **Scene system**: `lib/data/scenes.ts` defines each scene's gradients/opacity tokens; `useSceneStore` cycles through `SCENE_ORDER`. Scene-aware components (`Sky`, `StarsLayer`, …) just read `current` from the store. Adding a new scene = add one entry to both `SCENES` and `SCENE_ORDER`, no component changes.

### What lives at the root vs in services

- `frontend/app/globals.css` ports the CSS custom properties from `reference.html` (`--bg`, `--a1..a4`, `--teal`, `--pink`, etc.). Tailwind exposes them as `bg-bg`, `text-accent-2`, etc. via `tailwind.config.ts`.
- There is no `app/layout.tsx`: `app/[locale]/layout.tsx` and `app/(dev)/layout.tsx` are the root layouts (each renders `<html>`, so `lang` is right in the server HTML), and `app/global-not-found.tsx` serves unmatched URLs. The legacy CRT/grain/vignette overlays live in `app/[locale]/(legacy)/layout.tsx`.

## Conventions and gotchas

- **Windows line endings**: `git add` emits CRLF warnings — that's `core.autocrlf=true` doing its job. Leave it.
- **Alembic location**: `backend/alembic/` is a sibling of `app/`, not inside it. `prepend_sys_path = .` in `alembic.ini` makes `app.*` imports work inside `env.py`. Don't move it.
- **`focus_session_service.get_owned`** is called by `api/v1/sessions/router.py:get_session` and is the same helper that `complete` / `cancel` use internally for the ownership check. Keep them all on this single public entry point.
- **AWS adapters are stubs**: `infrastructure/auth/providers/cognito.py` and `infrastructure/storage/s3.py` raise `NotImplementedError`. Do not import them outside `core/deps.py`'s dispatch path until they have real bodies.
- **Don't bypass `IRealtimePublisher`**: chat messages go through Redis even within the same process, so that scaling to >1 backend container Just Works.
- **Frontend types are committed**: `frontend/lib/api/types.gen.ts` is in git (see `.gitignore`'s `!` rule). Regenerate via the script; don't hand-edit.
- **MVP-only stubs**: payments (`shop/`), achievements seed, and the match-modal "candidate" picker (currently shows a fake match without a real candidate id) are intentionally incomplete. Look for `# v2`, `TODO`, or `# stub` comments before redesigning.

## Where to extend next (per the original plan)

- New matching algorithm → new `ICompatibilityStrategy` in `domain/services/strategies/`, wire via DI in `api/v1/matches/router.py:_service`
- Real auth provider → fill in `CognitoProvider.verify_access_token` against your User Pool's JWKS, set `AUTH_PROVIDER=cognito`
- Real storage → fill in `S3Storage` with `boto3` presigned URLs, inject via `deps.py`
- New scheduled job → add a coroutine to `worker.py`, `scheduler.schedule_interval(...)`
- Full AWS deployment → `infra/README.md` has the CDK stack plan and cost estimate (not implemented yet)
