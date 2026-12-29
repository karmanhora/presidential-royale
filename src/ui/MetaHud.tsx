import { useEffect, useSyncExternalStore, type CSSProperties } from "react";
import { EMOTES, type EmoteDef } from "../data/emotes";
import { LEVEL_TITLES } from "../data/economy";
import { playSfx } from "../game/audio/audio";
import { requestWheelPick, setEmoteWheel, useEmoteWheel } from "../state/emoteWheel";
import { dismissLevelUp, useLevelUp, type LevelUpNotice } from "../state/levelUp";
import { getLastMatch, isEquipped, ownsItem, subscribeProfile, useProfile } from "../state/profile";
import { CoinIcon, formatCash } from "./Currency";

const PARTY_COLORS = ["#c9a227", "#b3232a", "#1d4e9e", "#f3e2c0", "#241423", "#e7b54a"];

function burstBits(serial: number, count: number, reach: number): Array<{ dx: number; dy: number; rot: number; delay: number; color: string; round: boolean }> {
  const bits = [];
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + serial * 0.61;
    const dist = reach * (0.55 + ((i * 37 + serial * 11) % 45) / 100);
    bits.push({
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist * 0.82 - reach * 0.18),
      rot: (i * 67 + serial * 17) % 360,
      delay: (i % 6) * 0.03,
      color: PARTY_COLORS[i % PARTY_COLORS.length],
      round: i % 4 === 0,
    });
  }
  return bits;
}

/** Taunt wheel: 8 wedges around a paper disc. Number keys and clicks pick, T/Esc/move closes. */
export function EmoteWheel() {
  const wheel = useEmoteWheel();
  const profile = useProfile();
  if (!wheel.open) return null;
  return (
    <div className="emote-wheel-layer" role="dialog" aria-label="Emote wheel" data-testid="emote-wheel">
      <div className="emote-wheel-disc">
        <div className="emote-wheel-hub">
          <span className="emote-wheel-hub-kicker">Taunt wheel</span>
          <span className="emote-wheel-hub-title">Emotes</span>
          <span className="emote-wheel-hub-hint">
            1–8 or click to pick
            <br />
            T / Esc closes · move cancels
          </span>
        </div>
        {EMOTES.map((def: EmoteDef) => {
          const angle = ((def.slot - 1) / EMOTES.length) * Math.PI * 2;
          const x = 50 + Math.sin(angle) * 37;
          const y = 50 - Math.cos(angle) * 37;
          const owned = ownsItem(profile, def.id);
          const equipped = isEquipped(profile, def.id);
          const classes = [
            "emote-slot",
            wheel.highlight === def.slot ? "is-highlighted" : "",
            equipped ? "is-equipped" : "",
            owned ? "" : "is-locked",
          ]
            .filter(Boolean)
            .join(" ");
          return (
            <button
              key={def.id}
              type="button"
              className={classes}
              data-testid={`emote-slot-${def.slot}`}
              data-emote={def.id}
              aria-label={`${def.slot}. ${def.name}${owned ? (equipped ? " (equipped)" : "") : " (locked, buy in the shop)"}`}
              aria-pressed={wheel.highlight === def.slot}
              style={{ left: `${x}%`, top: `${y}%` }}
              onPointerEnter={() => setEmoteWheel({ highlight: def.slot })}
              onFocus={() => setEmoteWheel({ highlight: def.slot })}
              onClick={(event) => {
                event.stopPropagation();
                requestWheelPick(def.slot);
              }}
            >
              <span className="emote-slot-key">{def.slot}</span>
              <span className="emote-slot-name">{def.name}</span>
              <span className="emote-slot-meta">{equipped ? "★ Equipped" : owned ? "Ready" : "Locked · shop"}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function LevelUpCard({ notice }: { notice: LevelUpNotice }) {
  const line = [...LEVEL_TITLES].reverse().find((entry) => notice.level >= entry.from)?.line ?? "";
  const bits = burstBits(notice.serial, 34, 260);
  useEffect(() => {
    playSfx("levelUp");
    const timer = window.setTimeout(() => dismissLevelUp(), 6500);
    return () => window.clearTimeout(timer);
  }, [notice.serial]);
  return (
    <div className="levelup-layer" role="dialog" aria-label="Level up" data-testid="levelup-overlay">
      <div className="levelup-card">
        <div className="levelup-rays" aria-hidden="true" />
        <div className="levelup-confetti" aria-hidden="true" data-testid="levelup-confetti">
          {bits.map((bit, index) => (
            <span
              key={index}
              style={
                {
                  "--dx": `${bit.dx}px`,
                  "--dy": `${bit.dy}px`,
                  "--rot": `${bit.rot}deg`,
                  "--delay": `${bit.delay}s`,
                  "--bit": bit.color,
                  borderRadius: bit.round ? "50%" : "1px",
                } as CSSProperties
              }
            />
          ))}
        </div>
        <p className="levelup-kicker">Approval is up · Level {notice.level}</p>
        <h2 className="levelup-title" data-testid="levelup-title">
          Level Up — <span className="levelup-title-accent">{notice.title}</span>
        </h2>
        <p className="levelup-sub">{line}</p>
        <div className="levelup-meta">
          <span>Level {notice.level}</span>
          <span className={notice.titleUnlocked ? "is-new-title" : ""}>
            {notice.titleUnlocked ? `New title: ${notice.title}` : `Title: ${notice.title}`}
          </span>
        </div>
        <button type="button" className="levelup-btn" onClick={() => dismissLevelUp()}>
          Keep campaigning
        </button>
      </div>
    </div>
  );
}

/** Level-up celebration. Lives at the HUD root so it shows over win/lose cards and the wheel. */
export function LevelUpOverlay() {
  const notice = useLevelUp();
  if (!notice) return null;
  return <LevelUpCard notice={notice} />;
}

/** Campaign payout slip on the match-over card: itemised Campaign Cash and XP. */
export function MatchPayout() {
  const summary = useSyncExternalStore(subscribeProfile, getLastMatch, getLastMatch);
  if (!summary) return null;
  return (
    <section className="match-payout" aria-label="Campaign payout" data-testid="match-payout">
      <header className="match-payout-head">
        <h3>Campaign payout</h3>
        <span>{summary.dailyFirst ? "First match of the day · bonus paid" : "Match settled"}</span>
      </header>
      <ul className="match-payout-lines">
        {summary.lines.map((line) => (
          <li key={line.key}>
            <span className="match-payout-label">
              {line.label}
              <small>{line.detail}</small>
            </span>
            <span className="match-payout-cash">+{line.cash} CC</span>
            <span className="match-payout-xp">{line.xp > 0 ? `+${line.xp} XP` : "—"}</span>
          </li>
        ))}
      </ul>
      <div className="match-payout-totals">
        <span className="match-payout-total-cash">
          <CoinIcon size={15} /> +{formatCash(summary.cash)} Campaign Cash
        </span>
        <span className="match-payout-total-xp">+{formatCash(summary.xp)} XP</span>
      </div>
      <p className="match-payout-progress">
        {summary.levelAfter > summary.levelBefore ? (
          <strong>
            Level {summary.levelBefore} → {summary.levelAfter} · {summary.titleAfter}
          </strong>
        ) : (
          <span>
            Level {summary.levelAfter} · {summary.titleAfter}
          </span>
        )}
        {" · "}
        Trail stop {summary.passTierAfter} ({summary.tierProgress}/{1000} XP)
        <span className="match-payout-daily">Daily bonus</span>
      </p>
    </section>
  );
}
