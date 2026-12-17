"use client";

import { useLocale, useTranslations } from "next-intl";
import { useEffect, useState } from "react";

import { config } from "@/lib/config";
import { ENERGY_ID } from "@/lib/lbt/constants";
import { useChimeStore } from "@/lib/lbt/chimeStore";
import { useLbtStore } from "@/lib/lbt/sessionStore";
import { currentSkyTopic, localizeSkyTopic, useSkyTopics } from "@/lib/lbt/skyTopics";
import { formatWaited, waitStage } from "@/lib/lbt/waiting";

import { ChimeToggle } from "./ChimeToggle";
import { Notice } from "./Notice";
import { TownSky } from "./Townscape";
import { JojoInvitation } from "./JojoInvitation";
import { useEffectiveLooks } from "@/lib/lbt/looks";
import { ThemeSkyDecor } from "./ThemeDecor";

export function WaitingView({ android = false }: { android?: boolean }) {
  const t = useTranslations("lbt");
  const locale = useLocale();
  const theme = useEffectiveLooks().style;
  const chimeOn = useChimeStore((s) => s.enabled);
  const energy = useLbtStore((s) => s.energy);
  const cancelWaiting = useLbtStore((s) => s.cancelWaiting);
  const mode = useLbtStore((s) => s.mode);
  const connection = useLbtStore((s) => s.connection);
  const waitingSince = useLbtStore((s) => s.waitingSince);
  const jojoAvailableAt = useLbtStore((s) => s.jojoAvailableAt);
  const invitation = useLbtStore((s) => s.companionInvitation);
  const answering = useLbtStore((s) => s.companionAnswering);
  const answerCompanion = useLbtStore((s) => s.answerCompanion);
  const skyTopic = useLbtStore((s) => s.skyTopic);
  const takeSkyTopic = useLbtStore((s) => s.takeSkyTopic);
  const loadTopics = useSkyTopics((s) => s.load);
  const nextTopic = useSkyTopics((s) => s.next);
  const topic = localizeSkyTopic(useSkyTopics(currentSkyTopic), locale);
  const [now, setNow] = useState(() => Date.now());

  // Today's sky topic, so the wait can be spent picking an opening line.
  useEffect(() => {
    void loadTopics(mode, config.apiBaseUrl);
  }, [loadTopics, mode]);

  // Tick once a second for the elapsed clock and the stage hints. The clock
  // itself is aria-hidden; only the stage text is announced, when it changes.
  useEffect(() => {
    if (waitingSince === null) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [waitingSince]);

  const elapsedMs = waitingSince === null ? 0 : Math.max(0, now - waitingSince);
  const stage = waitStage(elapsedMs);

  return (
    <main className="view waiting-view">
      <div className="waiting-card">
        <TownSky />
        {theme ? <ThemeSkyDecor /> : null}
        <div className="waiting-lamp" aria-hidden="true">
          <span />
        </div>
        <p className="eyebrow">{t("waiting.eyebrow")}</p>
        <h1 tabIndex={-1}>
          {/* the first line follows the hour (<html data-lbt-time>) */}
          <span className="by-time t-dawn">{t("waiting.titleTopDawn")}</span>
          <span className="by-time t-day">{t("waiting.titleTopDay")}</span>
          <span className="by-time t-dusk">{t("waiting.titleTopDusk")}</span>
          <span className="by-time t-night">{t("waiting.titleTop")}</span>
          <br />
          {t("waiting.titleBottom")}
        </h1>
        <p>
          {t("waiting.yourEnergy", {
            energy: t(`energy.${ENERGY_ID[energy]}.name`),
          })}
          <br />
          {t("waiting.breathe")}
        </p>
        {mode === "live" ? <p className="waiting-town">{t("waiting.searching")}</p> : null}
        <p className="waiting-elapsed" aria-hidden="true">
          {t("waiting.elapsed", { time: formatWaited(elapsedMs) })}
        </p>
        {connection === "offline" ? (
          <p className="waiting-offline" role="status">
            {t("waiting.offline")}
          </p>
        ) : null}
        {stage !== "early" && mode === "live" ? (
          <p className="waiting-long" role="status">
            {t(stage === "long" ? "waiting.longWait" : `waiting.stage.${stage}`)}
          </p>
        ) : null}
        <section className="waiting-opener" aria-labelledby="waiting-opener-title">
          <h2 id="waiting-opener-title">{t("waiting.openerLabel")}</h2>
          {skyTopic ? (
            <p role="status">{t("sky.taken", { word: skyTopic })}</p>
          ) : (
            <>
              <p className="waiting-opener-word">{topic.word}</p>
              <p>{t("waiting.openerHint")}</p>
              <div className="waiting-opener-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={() => takeSkyTopic(topic.word)}
                >
                  {t("waiting.takeTopic")}
                </button>
                <button type="button" className="text-button" onClick={nextTopic}>
                  {t("sky.another")} <span aria-hidden="true">↻</span>
                </button>
              </div>
            </>
          )}
        </section>
        {invitation ? (
          <section
            className="companion-invitation"
            aria-labelledby="companion-title"
            aria-live="polite"
          >
            <h2 id="companion-title">{t("companion.inviteTitle")}</h2>
            {invitation.nickname ? <p>{invitation.nickname}</p> : null}
            <p>{t("companion.inviteBody")}</p>
            <div className="companion-actions">
              <button
                type="button"
                className="primary-button"
                disabled={answering || connection !== "open"}
                onClick={() => answerCompanion(true)}
              >
                {answering ? t("companion.answering") : t("companion.accept")}
              </button>
              <button
                type="button"
                className="text-button"
                disabled={answering || connection !== "open"}
                onClick={() => answerCompanion(false)}
              >
                {t("companion.decline")}
              </button>
            </div>
          </section>
        ) : null}
        {mode === "live" && !android ? <JojoInvitation key={jojoAvailableAt} /> : null}
        <Notice />
        <div className="waiting-progress">
          <span />
        </div>
        <p className="waiting-cue">
          {t(chimeOn ? "cues.waitingOn" : "cues.waitingOff")} <ChimeToggle />
        </p>
        <button type="button" className="text-button" onClick={cancelWaiting}>
          {t("waiting.cancel")}
        </button>
      </div>
    </main>
  );
}
