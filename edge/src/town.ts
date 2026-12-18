/**
 * LowBatteryTown session logic: waiting room, pairing, chat relay, mutual
 * extension, leaving, reports and the periodic sweep. A port of
 * backend/app/domain/services/lbt_service.py; frames are identical so the
 * frontend's liveTransport works unchanged.
 */
import {
  InputError,
  MESSAGE_MAX,
  REPORT_NOTE_MAX,
  REPORT_REASONS,
  type OpenHours,
  cleanText,
  isOpen,
  maskContacts,
  parseProfile,
  pickPartner,
  type Preference,
  type Waiting,
} from "./rules";
import type { Conversation, Line, TownStore } from "./store";
import type { FunnelEvent } from "./dailyStats";
import { avatarPair } from "./avatars";
import { COMPANION_ID, COMPANION_PROFILE, companionProfile, publicProfile, INVITE_MS, type CompanionInvite } from "./companion";
import { JOJO_PROFILE, JOJO_WAIT_MS, declaresMinor, isJojo, jojoId, type JojoReply } from "./jojo";

export interface TownConfig {
  sessionMs: number;
  graceMs: number;
  relaxAfterMs: number;
  /** Tell the owner once a visitor has waited this long unpaired. */
  alertAfterMs: number;
  /** At most one owner alert per this gap. */
  alertGapMs: number;
  offlineAfterMs: number;
  blockMs: number;
  openHours: OpenHours | null;
  timeZone: string;
  hoursLabel: string;
}

export const DEFAULT_CONFIG: TownConfig = {
  sessionMs: 420_000,
  graceMs: 60_000,
  relaxAfterMs: 30_000,
  alertAfterMs: 20_000,
  alertGapMs: 120_000,
  offlineAfterMs: 45_000,
  blockMs: 24 * 3600_000,
  openHours: null,
  timeZone: "Asia/Taipei",
  hoursLabel: "",
};

export type Frame = Record<string, unknown> & { type: string };

export interface ReportRecord {
  id: string;
  conversationId: string;
  reporterGuestId: string;
  reportedGuestId: string;
  reason: string;
  note: string | null;
  transcript: { from: "reporter" | "reported"; text: string; at: string }[];
  reporterProfile: Record<string, unknown>;
  reportedProfile: Record<string, unknown>;
  status: "open";
  createdAt: string;
}

export interface TownDeps {
  store: TownStore;
  send: (guestId: string, frame: Frame) => void;
  now: () => number;
  newId: () => string;
  saveReport?: (record: ReportRecord) => Promise<void>;
  config: TownConfig;
  suspendedUntil?: (guestId: string) => number | null;
  /**
   * Bump one aggregate daily funnel counter (admin-only metric; counts
   * only, never who or what was said). `waitedMs` is set for wait_abandon.
   */
  onFunnel?: (event: FunnelEvent, now: number, waitedMs?: number) => Promise<void>;
  /** "Someone is waiting" to the owner's phone (battery, intent and wait only). */
  onLonelyWaiter?: (alert: { energy: number; preference: Preference; waitedMs: number }) => Promise<void>;
  jojoReply?: JojoReply;
}

const iso = (ms: number) => new Date(ms).toISOString();

export class Town {
  private readonly store: TownStore;
  private readonly cfg: TownConfig;
  /** In-flight inference only; durable chat state remains in TownStore. */
  private readonly jojoRequests = new Map<string, AbortController>();
  private readonly jojoStarts = new Set<string>();

  constructor(private readonly deps: TownDeps) {
    this.store = deps.store;
    this.cfg = deps.config;
  }

  // ── read side ──────────────────────────────────────────────────────

  async status() {
    const now = this.deps.now();
    return {
      online: await this.store.countOnline(now - this.cfg.offlineAfterMs),
      waiting: (await this.store.listWaiting()).length,
      open: await this.openNow(now),
      hours: this.cfg.hoursLabel,
    };
  }

  /** Open to new matching: within opening hours AND not in an admin
   *  maintenance pause. Every entry point and the pairing pass gate on this. */
  private async openNow(now: number): Promise<boolean> {
    return isOpen(now, this.cfg.openHours, this.cfg.timeZone) && !(await this.store.maintenance());
  }

  // ── connection lifecycle ───────────────────────────────────────────

  /** Mark online and replay current state to a (re)connecting socket. */
  async connect(guestId: string) {
    const now = this.deps.now();
    await this.store.touchOnline(guestId, now);
    if (this.suspended(guestId)) {
      await this.restrict(guestId);
      this.deps.send(guestId, { type: "lbt.error", code: "guest_suspended" });
      return;
    }
    const c = await this.current(guestId);
    if (c) {
      this.deps.send(guestId, this.matchedFrame(c, guestId, now));
      for (const line of await this.store.transcript(c.id)) {
        this.deps.send(guestId, messageFrame(line, guestId));
      }
      for (const voter of (await this.store.extendVotes(c.id)).sort()) {
        this.deps.send(guestId, { type: "lbt.extend_requested", by: voter === guestId ? "me" : "partner" });
      }
      return;
    }
    const waiting = (await this.store.listWaiting()).find((w) => w.guestId === guestId);
    if (waiting) {
      this.sendWaiting(waiting);
      const invite = await this.store.companionInvite();
      if (invite?.guestId === guestId && invite.expiresAt > now) this.sendCompanionInvite(invite);
      return;
    }
    if (guestId === COMPANION_ID) {
      const invite = await this.store.companionInvite();
      if (invite && invite.expiresAt > now) {
        const target = (await this.store.listWaiting()).find((w) => w.guestId === invite.guestId);
        if (target) {
          this.deps.send(guestId, { type: "lbt.companion_pending", id: invite.id, profile: target.profile, nickname: publicProfile(invite.profile ?? COMPANION_PROFILE).nickname });
          return;
        }
      }
    }
    // Neither chatting nor waiting: a client that missed lbt.ended reconciles.
    this.deps.send(guestId, { type: "lbt.idle" });
  }

  async heartbeat(guestId: string) {
    await this.store.touchOnline(guestId, this.deps.now());
  }

  /** The guest's last socket closed. Leave the queue now; an open chat ends
   *  in the sweep only if they don't come back within offlineAfter. */
  async disconnect(guestId: string) {
    await this.cancelCompanionFor(guestId, "disconnected");
    await this.abandonWait(guestId);
    await this.store.touchOnline(guestId, this.deps.now());
  }

  /**
   * Leave the queue unmatched, counting the funnel abandon step with how
   * long they waited. No-op when they were not waiting, so cancel /
   * disconnect / sweep can all call it without double counting.
   */
  private async abandonWait(guestId: string) {
    const waiting = (await this.store.listWaiting()).find((w) => w.guestId === guestId);
    if (!waiting) return;
    await this.store.dequeue(guestId);
    const now = this.deps.now();
    await this.deps.onFunnel?.("wait_abandon", now, Math.max(0, now - waiting.joinedAt));
  }

  // ── waiting room & pairing ─────────────────────────────────────────

  /**
   * `source` says which button brought them here, for the funnel counters:
   * "enter" (走進小鎮 on the home form), "rematch" (再配一位 after a chat)
   * or "reconnect" (the client re-enqueueing after a dropped connection).
   * Anything else is treated as "enter" (older clients send no source).
   */
  async join(guestId: string, rawProfile: unknown, adult: boolean, source?: unknown) {
    if (guestId === COMPANION_ID) throw new InputError("admin_cannot_queue");
    const now = this.deps.now();
    const via = source === "rematch" || source === "reconnect" ? source : "enter";
    // Count the press itself (even if the town then turns them away), at
    // most once per few seconds per guest so a stuck button can't inflate
    // the funnel. The dedupe counter is the usual abuse-limit store, never
    // the stats table.
    if (via !== "reconnect" && (await this.store.hit(`funnel:${via}:${guestId}`, 1, 5_000, now))) {
      await this.deps.onFunnel?.(via, now);
    }
    this.requireAllowed(guestId);
    if (adult !== true) throw new InputError("age_required");
    if (!(await this.openNow(now))) throw new InputError("closed");
    const profile = parseProfile(rawProfile);
    if (await this.current(guestId)) throw new InputError("already_in_conversation");
    await this.store.touchOnline(guestId, now);
    const already = (await this.store.listWaiting()).find((w) => w.guestId === guestId);
    if (already) {
      // A duplicate join (double tap, reconnect race) keeps the original
      // place and wait start; it is not a new queue episode.
      this.sendWaiting(already);
      await this.pairWaiting();
      return;
    }
    await this.store.enqueue({ guestId, profile, joinedAt: now });
    await this.deps.onFunnel?.("queue_start", now);
    this.sendWaiting({ guestId, profile, joinedAt: now });
    await this.pairWaiting();
  }

  async cancel(guestId: string) {
    await this.cancelCompanionFor(guestId, "cancelled");
    await this.abandonWait(guestId);
  }

  private sendWaiting(waiting: Waiting) {
    this.deps.send(waiting.guestId, {
      type: "lbt.waiting", since: iso(waiting.joinedAt),
      ...(this.deps.jojoReply ? { jojo_available_at: iso(waiting.joinedAt + JOJO_WAIT_MS), server_now: iso(this.deps.now()) } : {}),
    });
  }

  /** Never auto-match an AI. Consent and the full wait are checked on the server. */
  async startJojo(guestId: string, consent: unknown) {
    this.requireAllowed(guestId);
    if (!this.deps.jojoReply) throw new InputError("jojo_unavailable");
    if (consent !== true) throw new InputError("jojo_consent_required");
    if (guestId === COMPANION_ID || isJojo(guestId)) throw new InputError("not_waiting");
    if (this.jojoStarts.has(guestId)) throw new InputError("jojo_busy");
    this.jojoStarts.add(guestId);
    try {
      const now = this.deps.now();
      if (!(await this.openNow(now))) throw new InputError("closed");
      if (await this.current(guestId)) return this.connect(guestId);
      // Prefer a real match if someone arrived just as the visitor clicked.
      await this.pairWaiting();
      if (await this.current(guestId)) return;
      const waiting = (await this.store.listWaiting()).find(w => w.guestId === guestId);
      const seen = await this.store.lastSeen(guestId);
      if (!waiting || seen === null || seen < now - this.cfg.offlineAfterMs) throw new InputError("not_waiting");
      if (now - waiting.joinedAt < JOJO_WAIT_MS) throw new InputError("jojo_too_early");
      if ((await this.store.blockedFor(guestId, now)).has(jojoId(guestId))) throw new InputError("jojo_unavailable");
      if (!(await this.store.hit("jojo:start:" + guestId, 4, 3600_000, now))) throw new InputError("slow_down");
      await this.startConversation(waiting, { guestId: jojoId(guestId), profile: JOJO_PROFILE, joinedAt: now }, now);
      const c = await this.current(guestId);
      if (c?.profileB.role === "ai") await this.deliverJojo(c, "我是「你家貓咪會後空翻嗎」，小鎮的 AI 居民。想隨便聊，還是讓我逗你一下？");
    } finally { this.jojoStarts.delete(guestId); }
  }

  /** Offer without removing the visitor from normal matching. Acceptance is explicit. */
  async inviteCompanion(target: unknown, identity: unknown = "male") {
    const profile = companionProfile(identity);
    if (!profile) throw new InputError("invalid_companion_identity");
    if (typeof target !== "string") throw new InputError("not_waiting");
    this.requireAllowed(COMPANION_ID);
    this.requireAllowed(target);
    const now = this.deps.now();
    if (!(await this.openNow(now))) throw new InputError("closed");
    if (await this.current(COMPANION_ID)) throw new InputError("companion_busy");
    const pending = await this.store.companionInvite();
    if (pending && pending.expiresAt > now) throw new InputError("companion_busy");
    if (pending) await this.clearCompanion("expired");
    const visitor = (await this.store.listWaiting()).find((w) => w.guestId === target);
    const seen = await this.store.lastSeen(target);
    if (!visitor || seen === null || seen < now - this.cfg.offlineAfterMs) throw new InputError("not_waiting");
    if ((await this.store.blockedFor(target, now)).has(COMPANION_ID)) throw new InputError("pair_blocked");
    if (!(await this.store.hit(`companion:invite:${target}`, 1, INVITE_MS, now))) throw new InputError("slow_down");
    const invite: CompanionInvite = { id: this.deps.newId(), guestId: target, expiresAt: now + INVITE_MS, profile };
    await this.store.saveCompanionInvite(invite);
    this.sendCompanionInvite(invite);
    this.deps.send(COMPANION_ID, { type: "lbt.companion_pending", id: invite.id, profile: visitor.profile, nickname: publicProfile(invite.profile ?? COMPANION_PROFILE).nickname });
  }

  async answerCompanion(guestId: string, id: unknown, accept: boolean) {
    this.requireAllowed(guestId);
    this.requireAllowed(COMPANION_ID);
    const invite = await this.store.companionInvite();
    if (!invite || invite.id !== id || invite.guestId !== guestId) throw new InputError("invite_unavailable");
    const now = this.deps.now();
    const adminSeen = await this.store.lastSeen(COMPANION_ID);
    const target = (await this.store.listWaiting()).find((w) => w.guestId === guestId);
    if (invite.expiresAt <= now || adminSeen === null || adminSeen < now - this.cfg.offlineAfterMs || !target) {
      await this.clearCompanion("expired");
      throw new InputError("invite_unavailable");
    }
    if (!accept) return this.clearCompanion("declined");
    if (!(await this.openNow(now))) {
      await this.clearCompanion("cancelled");
      throw new InputError("closed");
    }
    if (await this.current(COMPANION_ID)) throw new InputError("companion_busy");
    if ((await this.store.blockedFor(guestId, now)).has(COMPANION_ID)) throw new InputError("pair_blocked");
    await this.clearCompanion("accepted");
    await this.startConversation(target, { guestId: COMPANION_ID, profile: invite.profile ?? COMPANION_PROFILE, joinedAt: now }, now);
  }

  private sendCompanionInvite(invite: CompanionInvite) {
    this.deps.send(invite.guestId, {
      type: "lbt.companion_invite", id: invite.id, nickname: publicProfile(invite.profile ?? COMPANION_PROFILE).nickname,
      expires_at: iso(invite.expiresAt), server_now: iso(this.deps.now()),
    });
  }

  private async cancelCompanionFor(guestId: string, reason: string) {
    const invite = await this.store.companionInvite();
    if (invite && (guestId === COMPANION_ID || invite.guestId === guestId)) await this.clearCompanion(reason);
  }

  private async clearCompanion(reason: string) {
    const invite = await this.store.companionInvite();
    if (!invite) return;
    await this.store.clearCompanionInvite();
    for (const g of [invite.guestId, COMPANION_ID]) {
      this.deps.send(g, { type: "lbt.companion_cleared", id: invite.id, reason });
    }
  }

  /** Pair everyone who can be paired right now; returns pairs made. */
  async pairWaiting(): Promise<number> {
    const now = this.deps.now();
    if (await this.store.maintenance()) return 0;
    const queued = await this.store.listWaiting();
    for (const w of queued) if (this.suspended(w.guestId)) await this.restrict(w.guestId);
    const pool = (await this.store.listWaiting()).sort((a, b) => a.joinedAt - b.joinedAt);
    const taken = new Set<string>();
    let made = 0;
    for (const me of pool) {
      if (taken.has(me.guestId)) continue;
      const others = pool.filter((w) => !taken.has(w.guestId) && w.guestId !== me.guestId);
      const partner = pickPartner(
        me,
        others,
        now,
        this.cfg.relaxAfterMs,
        await this.store.blockedFor(me.guestId, now),
      );
      if (!partner) continue;
      taken.add(me.guestId).add(partner.guestId);
      await this.startConversation(me, partner, now);
      made += 1;
    }
    return made;
  }

  private async startConversation(a: Waiting, b: Waiting, now: number) {
    await this.cancelCompanionFor(a.guestId, "matched");
    await this.cancelCompanionFor(b.guestId, "matched");
    await this.store.dequeue(a.guestId);
    await this.store.dequeue(b.guestId);
    const c: Conversation = {
      id: this.deps.newId(),
      guestA: a.guestId,
      guestB: b.guestId,
      profileA: a.profile,
      profileB: b.profile,
      startedAt: now,
      endsAt: now + this.cfg.sessionMs,
      extensions: 0,
    };
    await this.store.saveConversation(c);
    if (b.profile.role !== "ai") {
      const companion = a.guestId === COMPANION_ID || b.guestId === COMPANION_ID ||
        a.profile.role === "admin" || b.profile.role === "admin";
      await this.deps.onFunnel?.(companion ? "match_companion" : "match_regular", now);
    }
    for (const g of [a.guestId, b.guestId]) this.deps.send(g, this.matchedFrame(c, g, now));
  }

  // ── inside a conversation ──────────────────────────────────────────

  async sendMessage(guestId: string, rawText: unknown) {
    const text = maskContacts(cleanText(rawText, MESSAGE_MAX));
    if (!text) throw new InputError("empty_message");
    const c = await this.require(guestId);
    const now = this.deps.now();
    if (c.endsAt <= now) throw new InputError("time_up");
    const aiPartner = isJojo(partnerOf(c, guestId));
    if (aiPartner && declaresMinor(text)) {
      this.deps.send(guestId, { type: "lbt.error", code: "age_required" });
      await this.close(c, { [guestId]: "left" });
      return;
    }
    if (aiPartner && this.jojoRequests.has(c.id)) throw new InputError("jojo_busy");
    const controller = aiPartner ? new AbortController() : null;
    if (controller) this.jojoRequests.set(c.id, controller);
    try {
      if (aiPartner && (!this.deps.jojoReply ||
          !(await this.store.hit("jojo:minute:" + guestId, 12, 60_000, now)) ||
          !(await this.store.hit("jojo:hour:" + guestId, 60, 3600_000, now)) ||
          !(await this.store.hit("jojo:day:" + Math.floor(now / 86_400_000), 1000, 86_400_000, now)))) {
        throw new InputError("jojo_unavailable");
      }
      const line: Line = { id: this.deps.newId(), from: guestId, text, at: now };
      await this.store.appendLine(c.id, line);
      for (const g of [guestId, partnerOf(c, guestId)]) this.deps.send(g, messageFrame(line, g));
      if (controller && this.deps.jojoReply) {
        this.deps.send(guestId, { type: "lbt.typing" });
        const timeout = setTimeout(() => controller.abort(), 15_000);
        let abortListener: () => void = () => {};
        const aborted = new Promise<never>((_, reject) => {
          abortListener = () => reject(new Error("jojo_aborted"));
          controller.signal.addEventListener("abort", abortListener, { once: true });
          if (controller.signal.aborted) abortListener();
        });
        try {
          const lines = await this.store.transcript(c.id);
          const reply = await Promise.race([this.deps.jojoReply(lines, guestId, controller.signal), aborted]);
          if (!controller.signal.aborted) await this.deliverJojo(c, reply);
        } catch {
          // Never log prompts, transcripts, generated output or provider error bodies.
          if (await this.store.getConversation(c.id)) this.deps.send(guestId, { type: "lbt.error", code: "jojo_unavailable" });
        } finally {
          clearTimeout(timeout);
          controller.signal.removeEventListener("abort", abortListener);
        }
      }
    } finally { if (controller) this.jojoRequests.delete(c.id); }
  }

  private async deliverJojo(c: Conversation, raw: string) {
    // A leave/report/timeout can finish while inference awaits external I/O.
    const current = await this.store.getConversation(c.id);
    if (!current || current.profileB.role !== "ai" || current.endsAt <= this.deps.now()) return;
    const text = maskContacts(cleanText(raw, 80));
    if (!text) return;
    const line: Line = { id: this.deps.newId(), from: c.guestB, text, at: this.deps.now() };
    await this.store.appendLine(c.id, line);
    this.deps.send(c.guestA, messageFrame(line, c.guestA));
  }

  async typing(guestId: string) {
    this.requireAllowed(guestId);
    const c = await this.current(guestId);
    if (c) this.deps.send(partnerOf(c, guestId), { type: "lbt.typing" });
  }

  async extend(guestId: string) {
    const c = await this.require(guestId);
    const now = this.deps.now();
    if (now >= c.endsAt + this.cfg.graceMs) throw new InputError("too_late");
    const partner = partnerOf(c, guestId);
    if (isJojo(partner)) await this.store.addExtendVote(c, partner);
    if (await this.store.addExtendVote(c, guestId)) {
      // Agreeing during the grace period still yields a full window.
      const updated: Conversation = {
        ...c,
        endsAt: Math.max(now, c.endsAt) + this.cfg.sessionMs,
        extensions: c.extensions + 1,
      };
      await this.store.saveConversation(updated);
      if (!isJojo(partner)) await this.deps.onFunnel?.("extend_both", now);
      await this.count7min(updated, now);
      for (const g of [guestId, partner]) this.deps.send(g, { type: "lbt.extended", ...this.timing(updated, now) });
      return;
    }
    this.deps.send(guestId, { type: "lbt.extend_requested", by: "me" });
    this.deps.send(partner, { type: "lbt.extend_requested", by: "partner" });
  }

  async leave(guestId: string) {
    await this.cancelCompanionFor(guestId, "cancelled");
    await this.abandonWait(guestId);
    const c = await this.current(guestId);
    if (!c) return;
    await this.close(c, { [guestId]: "left", [partnerOf(c, guestId)]: "partner_left" });
  }

  async block(guestId: string, conversationId: unknown) {
    const c = await this.require(guestId);
    if (c.id !== conversationId) throw new InputError("no_conversation");
    const partner = partnerOf(c, guestId);
    await this.store.blockPair(guestId, partner, this.deps.now() + this.cfg.blockMs);
    if ((await this.store.conversationIdOf(guestId)) === c.id) {
      await this.close(c, { [guestId]: "blocked", [partner]: "partner_left" });
    }
  }

  async report(guestId: string, reason: string, note: unknown): Promise<string> {
    if (!(REPORT_REASONS as readonly string[]).includes(reason)) throw new InputError("invalid_reason");
    if (!this.deps.saveReport) throw new Error("report storage not wired");
    const now = this.deps.now();
    const id = await this.store.conversationIdOf(guestId);
    const c = id ? await this.store.getConversation(id) : null;
    if (!c || (c.guestA !== guestId && c.guestB !== guestId)) throw new InputError("no_conversation");
    const partner = partnerOf(c, guestId);
    const record: ReportRecord = {
      id: this.deps.newId(),
      conversationId: c.id,
      reporterGuestId: guestId,
      reportedGuestId: partner,
      reason,
      note: cleanText(note, REPORT_NOTE_MAX) || null,
      transcript: (await this.store.transcript(c.id)).map((l) => ({
        from: l.from === guestId ? "reporter" : "reported",
        text: l.text,
        at: iso(l.at),
      })),
      reporterProfile: { ...profileOf(c, guestId) },
      reportedProfile: { ...profileOf(c, partner) },
      status: "open",
      createdAt: iso(now),
    };
    await this.deps.saveReport(record);
    await this.store.blockPair(guestId, partner, now + this.cfg.blockMs);
    if ((await this.store.conversationIdOf(guestId)) === c.id) {
      await this.close(c, { [guestId]: "reported", [partner]: "partner_left" });
    }
    return record.id;
  }

  // ── periodic work ──────────────────────────────────────────────────

  /** End timed-out or abandoned chats, drop absent waiters, pair the rest. */
  async sweep() {
    const now = this.deps.now();
    const cutoff = now - this.cfg.offlineAfterMs;
    const invite = await this.store.companionInvite();
    if (invite) {
      const seen = await this.store.lastSeen(COMPANION_ID);
      const targetSeen = await this.store.lastSeen(invite.guestId);
      if (invite.expiresAt <= now || seen === null || seen < cutoff || targetSeen === null || targetSeen < cutoff) {
        await this.clearCompanion("expired");
      }
    }
    for (const id of await this.store.activeConversationIds()) {
      const c = await this.store.getConversation(id);
      if (!c) continue;
      await this.count7min(c, now);
      if (c.profileB.role === "ai" && !this.deps.jojoReply) {
        await this.close(c, { [c.guestA]: "partner_disconnected" });
        continue;
      }
      const restricted = [c.guestA, c.guestB].find((g) => this.suspended(g));
      if (restricted) { await this.restrict(restricted); continue; }
      if (now >= c.endsAt + this.cfg.graceMs) {
        await this.close(c, { [c.guestA]: "timeout", [c.guestB]: "timeout" });
        continue;
      }
      const gone: string[] = [];
      for (const g of [c.guestA, c.guestB]) {
        if (isJojo(g)) continue;
        const seen = await this.store.lastSeen(g);
        if (seen === null || seen < cutoff) gone.push(g);
      }
      if (gone.length > 0) {
        const reasons: Record<string, string> = {};
        for (const g of [c.guestA, c.guestB]) reasons[g] = gone.includes(g) ? "left" : "partner_disconnected";
        await this.close(c, reasons);
      }
    }
    for (const w of await this.store.listWaiting()) {
      const seen = await this.store.lastSeen(w.guestId);
      if (seen === null || seen < cutoff) await this.abandonWait(w.guestId);
    }
    await this.store.pruneOnline(now - this.cfg.offlineAfterMs * 2);
    await this.store.pruneExpired(now);
    await this.pairWaiting();
    await this.alertOwner(now);
  }

  /**
   * After pairing: if someone has waited alertAfterMs with nobody to meet,
   * tell the owner (once per visitor, at most once per alertGapMs), unless
   * the companion console is already on duty and can see them.
   */
  private async alertOwner(now: number) {
    if (!this.deps.onLonelyWaiter) return;
    const waiting = await this.store.listWaiting();
    const alerted = await this.store.alertedWaiters();
    const live = new Set(waiting.map((w) => w.guestId));
    const kept = Object.fromEntries(Object.entries(alerted).filter(([g]) => live.has(g)));
    const due = waiting.find((w) => !(w.guestId in kept) && now - w.joinedAt >= this.cfg.alertAfterMs);
    const onDuty = (await this.store.lastSeen(COMPANION_ID) ?? 0) >= now - this.cfg.offlineAfterMs;
    const last = await this.store.lastOwnerAlert();
    if (due && !onDuty && (last === null || now - last >= this.cfg.alertGapMs)) {
      kept[due.guestId] = now;
      await this.store.setLastOwnerAlert(now);
      await this.store.setAlertedWaiters(kept);
      await this.deps.onLonelyWaiter({ energy: due.profile.energy, preference: due.profile.preference, waitedMs: now - due.joinedAt });
      return;
    }
    if (Object.keys(kept).length !== Object.keys(alerted).length) await this.store.setAlertedWaiters(kept);
  }

  /** Remove a reviewed guest from queue/invitations and end any active chat. */
  async restrict(guestId: string) {
    await this.cancelCompanionFor(guestId, "cancelled");
    await this.store.dequeue(guestId);
    const c = await this.current(guestId);
    if (c) await this.close(c, { [guestId]: "suspended", [partnerOf(c, guestId)]: "partner_left" });
  }

  private suspended(guestId: string) {
    return (this.deps.suspendedUntil?.(guestId) ?? 0) > this.deps.now();
  }
  private requireAllowed(guestId: string) {
    if (this.suspended(guestId)) throw new InputError("guest_suspended");
  }

  // ── helpers ────────────────────────────────────────────────────────

  private async current(guestId: string): Promise<Conversation | null> {
    const id = await this.store.conversationIdOf(guestId);
    return id ? this.store.getConversation(id) : null;
  }

  private async require(guestId: string): Promise<Conversation> {
    this.requireAllowed(guestId);
    const c = await this.current(guestId);
    if (!c) throw new InputError("no_conversation");
    const partner = partnerOf(c, guestId);
    if (this.suspended(partner)) { await this.restrict(partner); throw new InputError("no_conversation"); }
    return c;
  }

  /**
   * Count the chats_7min funnel step the first time a human conversation
   * is seen at or past its first window. The flag rides on the stored
   * conversation, so sweep / extend / close can all call this safely.
   */
  private async count7min(c: Conversation, now: number) {
    if (c.counted7min || c.profileA.role === "ai" || c.profileB.role === "ai") return;
    if (now - c.startedAt < this.cfg.sessionMs) return;
    c.counted7min = true;
    await this.store.saveConversation(c);
    await this.deps.onFunnel?.("chat_7min", now);
  }

  private async close(c: Conversation, reasons: Record<string, string>) {
    await this.count7min(c, this.deps.now());
    this.jojoRequests.get(c.id)?.abort();
    await this.store.closeConversation(c);
    for (const [g, reason] of Object.entries(reasons)) this.deps.send(g, { type: "lbt.ended", reason });
  }

  private timing(c: Conversation, now: number) {
    return { ends_at: iso(c.endsAt), grace_seconds: Math.round(this.cfg.graceMs / 1000), server_now: iso(now) };
  }

  private matchedFrame(c: Conversation, guestId: string, now: number): Frame {
    return {
      type: "lbt.matched",
      conversation_id: c.id,
      me: { ...publicProfile(profileOf(c, guestId)), avatar: avatarOf(c, guestId) },
      partner: { ...publicProfile(profileOf(c, partnerOf(c, guestId))), avatar: avatarOf(c, partnerOf(c, guestId)) },
      ...this.timing(c, now),
    };
  }
}

export function partnerOf(c: Conversation, guestId: string): string {
  if (guestId === c.guestA) return c.guestB;
  if (guestId === c.guestB) return c.guestA;
  throw new Error("guest is not part of this conversation");
}

/** The battery-family avatar for one side, fixed per conversation. */
function avatarOf(c: Conversation, guestId: string) {
  const [a, b] = avatarPair(c.id);
  return guestId === c.guestA ? a : b;
}

function profileOf(c: Conversation, guestId: string) {
  return guestId === c.guestA ? c.profileA : c.profileB;
}

function messageFrame(line: Line, recipient: string): Frame {
  return {
    type: "lbt.message",
    id: line.id,
    from: line.from === recipient ? "me" : "partner",
    text: line.text,
    at: iso(line.at),
  };
}
