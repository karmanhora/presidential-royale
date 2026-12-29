import { useCallback, useRef, useState } from "react";
import {
  PASS_EV_PER_TIER,
  PASS_EV_TOTAL,
  PASS_TIERS,
  PASS_TRACK,
  PASS_XP_PER_TIER,
  passProgress,
  type PassReward,
  type PassStop,
} from "../data/economy";
import { premiumItemLabel, shopItem } from "../data/shop";
import { playSfx, unlockAudio } from "../game/audio/audio";
import { claimPassTier, useProfile } from "../state/profile";
import { CoinIcon, DonorIcon, formatCash } from "./Currency";
import { ComingSoonModal } from "./Modals";

function rewardTitle(reward: PassReward, lane: "free" | "premium"): string {
  if (reward.kind === "cash") return `${formatCash(reward.amount)} Campaign Cash`;
  if (reward.kind === "dd") return `${reward.amount} Donor Dollars`;
  if (reward.kind === "preview") return reward.label;
  if (reward.kind === "item") {
    return lane === "free" ? shopItem(reward.itemId)?.name ?? premiumItemLabel(reward.itemId) : premiumItemLabel(reward.itemId);
  }
  return "";
}

function rewardKindLabel(reward: PassReward): string {
  if (reward.kind === "cash") return "CASH";
  if (reward.kind === "dd") return "DONOR";
  if (reward.kind === "preview") return "PREVIEW";
  return "ITEM";
}

function RewardBadge({ reward, lane }: { reward: PassReward; lane: "free" | "premium" }) {
  const title = rewardTitle(reward, lane);
  return (
    <div className={`pass-reward pass-reward--${reward.kind} pass-reward--${lane}`}>
      <span className="pass-reward-icon" aria-hidden="true">
        {reward.kind === "cash" ? (
          <CoinIcon size={22} />
        ) : reward.kind === "dd" ? (
          <DonorIcon size={22} />
        ) : reward.kind === "preview" ? (
          <span className="pass-star">★</span>
        ) : (
          <span className="pass-item-glyph">{lane === "premium" ? "✦" : "◆"}</span>
        )}
      </span>
      <span className="pass-reward-copy">
        <span className="pass-reward-kind">{rewardKindLabel(reward)}</span>
        <span className="pass-reward-name">{title}</span>
      </span>
    </div>
  );
}

function RouteMap({ tier, ev }: { tier: number; ev: number }) {
  // Decorative route: Des Moines to Washington, D.C. with the milestone stops called out.
  const milestones = [1, 8, 12, 16, 24, 30];
  const x = (t: number) => 40 + ((t - 1) / (PASS_TIERS - 1)) * 720;
  const y = (t: number) => 92 - Math.sin(((t - 1) / (PASS_TIERS - 1)) * Math.PI * 2.2) * 24 + ((t - 1) / (PASS_TIERS - 1)) * -26;
  const path = Array.from({ length: PASS_TIERS }, (_, i) => `${i === 0 ? "M" : "L"}${x(i + 1).toFixed(1)},${y(i + 1).toFixed(1)}`).join(" ");
  return (
    <svg className="pass-route-svg" viewBox="0 0 800 130" role="img" aria-label={`Road to 270 route: stop ${tier} of ${PASS_TIERS}, ${ev} electoral votes`}>
      <path d={path} className="route-road-shadow" />
      <path d={path} className="route-road" />
      {milestones.map((t) => {
        const stop = PASS_TRACK[t - 1];
        const reached = tier >= t;
        return (
          <g key={t} className={`route-stop${reached ? " is-reached" : ""}${t === tier ? " is-current" : ""}`}>
            <circle cx={x(t)} cy={y(t)} r={t === tier ? 9 : 5.5} />
            <text x={x(t)} y={y(t) - 14} textAnchor="middle" className="route-stop-tier">
              {t}
            </text>
            <text x={x(t)} y={y(t) + 25} textAnchor="middle" className="route-stop-name">
              {t === 30 ? "D.C." : stop.name.split(",")[0].toUpperCase()}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export function PassScreen() {
  const profile = useProfile();
  const pass = passProgress(profile.passXp);
  const [premiumModal, setPremiumModal] = useState(false);
  const [claimFlash, setClaimFlash] = useState<number | null>(null);
  const [denied, setDenied] = useState<number | null>(null);
  const currentRef = useRef<HTMLLIElement>(null);
  const allClaimed = PASS_TRACK.every((stop) => profile.passClaimed.includes(stop.tier));
  const claimableCount = PASS_TRACK.filter(
    (stop) => stop.tier <= pass.tier && !profile.passClaimed.includes(stop.tier),
  ).length;

  const handleClaim = useCallback(
    (stop: PassStop) => {
      unlockAudio();
      const result = claimPassTier(stop.tier);
      if (result.ok) {
        playSfx("uiStamp");
        if (stop.tier === 30 || (result.reward.kind === "item" && shopItem(result.reward.itemId)?.rarity === "legendary")) {
          playSfx("uiLegendary");
        }
        setDenied(null);
        setClaimFlash(stop.tier);
        window.setTimeout(() => setClaimFlash((cur) => (cur === stop.tier ? null : cur)), 900);
      } else {
        playSfx("uiDeny");
        setDenied(stop.tier);
        window.setTimeout(() => setDenied((cur) => (cur === stop.tier ? null : cur)), 520);
      }
    },
    [],
  );

  const jumpToCurrent = () => {
    currentRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  const xpRatio = pass.complete ? 1 : pass.into / PASS_XP_PER_TIER;

  return (
    <main className="pass" data-testid="pass-screen">
      <header className="pass-hero">
        <div className="pass-hero-copy">
          <p className="micro-label">Battle pass · 30 stops · Free lane open to everyone</p>
          <h2 className="pass-title">
            Campaign Trail <span className="pass-title-accent">Pass</span>
          </h2>
          <p className="pass-lede">
            Every match earns Pass XP equal to the XP on your profile. Each stop is 1,000 Pass XP and
            worth {PASS_EV_PER_TIER} electoral votes. Reach 270 and the trail ends in Washington, D.C.
          </p>
          <div className="pass-hero-actions">
            <button type="button" className="btn-ink" onClick={jumpToCurrent}>
              Jump to stop {pass.tier}
            </button>
            <span className="pass-claim-hint" data-testid="pass-claimable">
              {pass.complete
                ? allClaimed
                  ? "Every free reward claimed"
                  : `${claimableCount} rewards ready to claim`
                : claimableCount > 0
                  ? `${claimableCount} free reward${claimableCount === 1 ? "" : "s"} ready to claim`
                  : "No claims waiting · play a match to climb"}
            </span>
          </div>
        </div>
        <div className="pass-hero-board">
          <div className="pass-ev">
            <span className="micro-label">Electoral votes</span>
            <p className="pass-ev-figure" data-testid="pass-ev">
              <span className="pass-ev-num">{pass.ev}</span>
              <span className="pass-ev-max"> / {PASS_EV_TOTAL} EV</span>
            </p>
            <div className="pass-ev-bar" aria-hidden="true">
              <span className="pass-ev-fill" style={{ transform: `scaleX(${Math.max(0, Math.min(1, pass.ev / PASS_EV_TOTAL))})` }} />
              <span className="pass-ev-mid" />
            </div>
            <div className="pass-tier-line">
              <span data-testid="pass-tier">Stop {pass.tier} of {PASS_TIERS}</span>
              <span>
                {pass.complete ? "Trail complete" : `${formatCash(pass.into)} / ${formatCash(PASS_XP_PER_TIER)} XP to next stop`}
              </span>
            </div>
            <div className="pass-tier-bar" aria-hidden="true">
              <span className="pass-tier-fill" style={{ transform: `scaleX(${xpRatio})` }} />
              <span className="pass-tier-ticks" />
            </div>
          </div>
          <button
            type="button"
            className="pass-premium-note"
            data-testid="pass-premium-note"
            onClick={() => {
              playSfx("uiStamp");
              setPremiumModal(true);
            }}
          >
            <span className="pass-premium-stamp" aria-hidden="true">
              <em>FULL ACCESS</em>
              <strong>COMING SOON</strong>
            </span>
            <span className="pass-premium-copy">
              <strong>Premium lane is locked</strong>
              <span>
                Preview rewards: Golden Era gold suit (stop 12), Telephone Town Hall emote (stop 24) and Donor
                Dollars along the way. No purchase flow exists.
              </span>
            </span>
          </button>
        </div>
      </header>

      <section className="pass-map" aria-label="Road to 270 map">
        <RouteMap tier={pass.tier} ev={pass.ev} />
        <div className="pass-map-legend">
          <span><i className="legend-dot legend-dot--reached" /> Reached</span>
          <span><i className="legend-dot legend-dot--current" /> You are here</span>
          <span><i className="legend-dot" /> Ahead</span>
          <span className="legend-right">{pass.tier} / {PASS_TIERS} stops · {pass.ev} / {PASS_EV_TOTAL} EV</span>
        </div>
      </section>

      <div className="pass-columns" aria-hidden="true">
        <span />
        <span />
        <span className="pass-column-tag pass-column-tag--free">Free trail · everyone</span>
        <span className="pass-column-tag pass-column-tag--premium">
          Premium · <b>FULL ACCESS — COMING SOON</b>
        </span>
      </div>

      <ol className="pass-track" aria-label="Campaign Trail Pass stops">
        {PASS_TRACK.map((stop) => {
          const reached = stop.tier <= pass.tier;
          const claimed = profile.passClaimed.includes(stop.tier);
          const isCurrent = stop.tier === pass.tier && !pass.complete;
          const canClaim = reached && !claimed;
          return (
            <li
              key={stop.tier}
              ref={isCurrent ? currentRef : undefined}
              className={`pass-stop${reached ? " is-reached" : ""}${isCurrent ? " is-current" : ""}${claimed ? " is-claimed" : ""}${claimFlash === stop.tier ? " is-flashing" : ""}${denied === stop.tier ? " is-denied" : ""}`}
              data-testid={`pass-stop-${stop.tier}`}
            >
              <div className="stop-rail" aria-hidden="true">
                <span className="stop-shield">
                  <em>STOP</em>
                  <strong>{stop.tier}</strong>
                </span>
                <span className="stop-ev">{stop.ev} EV</span>
              </div>
              <div className="stop-name">
                <span className="stop-city">{stop.name}</span>
                <span className="stop-note">
                  {claimed ? "Reward collected" : reached ? (canClaim ? "Reward ready" : "Claimed") : `Reach ${formatCash((stop.tier - 1) * PASS_XP_PER_TIER)} pass XP`}
                </span>
              </div>
              <div className={`stop-cell stop-cell--free${claimFlash === stop.tier ? " is-flash" : ""}`}>
                <RewardBadge reward={stop.free} lane="free" />
                {claimed ? (
                  <span className="claim-stamp" data-testid={`pass-claimed-${stop.tier}`}>CLAIMED</span>
                ) : canClaim ? (
                  <button
                    type="button"
                    className="btn-claim"
                    data-testid={`pass-claim-${stop.tier}`}
                    onClick={() => handleClaim(stop)}
                  >
                    CLAIM
                  </button>
                ) : (
                  <span className="claim-locked" data-testid={`pass-locked-${stop.tier}`}>STOP {stop.tier}</span>
                )}
              </div>
              <div className="stop-cell stop-cell--premium">
                <RewardBadge reward={stop.premium} lane="premium" />
                <span className="premium-lock" aria-label="Premium reward: coming soon">
                  <svg width="12" height="14" viewBox="0 0 12 14" aria-hidden="true">
                    <rect x="1" y="6" width="10" height="7.2" rx="1.4" fill="currentColor" />
                    <path d="M3.2 6V4.2a2.8 2.8 0 015.6 0V6" fill="none" stroke="currentColor" strokeWidth="1.5" />
                  </svg>
                  SOON
                </span>
              </div>
            </li>
          );
        })}
        <li className="pass-finish">
          <span className="pass-finish-star" aria-hidden="true">★</span>
          <p>
            <strong>270 electoral votes · Washington, D.C.</strong>
            Stop 30 hands out the Newsprint weapon skin on the free lane. The premium lane stays
            locked — FULL ACCESS COMING SOON.
          </p>
        </li>
      </ol>

      <footer className="ticker-tape" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <span className="ticker-copy" key={copy}>
              PASS XP EQUALS MATCH XP ★ 1,000 XP PER STOP ★ FREE LANE FOR EVERYONE ★ NO TIER SKIPS FOR SALE ★
              NO PAY TO WIN ★ PREMIUM LANE: FULL ACCESS COMING SOON ★ 9 ELECTORAL VOTES PER STOP ★
            </span>
          ))}
        </div>
      </footer>

      <ComingSoonModal open={premiumModal} onClose={() => setPremiumModal(false)} variant="premium" />
    </main>
  );
}
