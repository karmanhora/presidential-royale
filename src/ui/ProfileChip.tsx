import { levelFromXp, nextTitleAt, passProgress } from "../data/economy";
import { useProfile } from "../state/profile";
import { CoinIcon, DonorIcon, formatCash } from "./Currency";

/**
 * Profile chip for the lobby header: level seal, title, approval-rating XP meter and both
 * wallet lines. Donor Dollars open the COMING SOON notice (they are never purchasable).
 */
export function ProfileChip({ onDonorClick }: { onDonorClick: () => void }) {
  const profile = useProfile();
  const info = levelFromXp(profile.xp);
  const next = nextTitleAt(info.level);
  const ratio = info.capped ? 1 : Math.max(0, Math.min(1, info.into / info.need));
  const pass = passProgress(profile.passXp);

  return (
    <div className="profile-chip" role="group" aria-label="Your campaign profile">
      <div className="profile-seal" aria-hidden="true">
        <span className="profile-seal-kicker">LV</span>
        <span className="profile-seal-num">{info.level}</span>
      </div>
      <div className="profile-main">
        <div className="profile-title-row">
          <p className="profile-title" data-testid="profile-title">
            {info.title}
          </p>
          <p className="profile-hint">
            {info.capped ? "Top of the ticket" : next ? `${next.title} at level ${next.level}` : "Top of the ticket"}
          </p>
        </div>
        <div
          className="profile-meter"
          role="meter"
          aria-valuemin={0}
          aria-valuemax={info.need}
          aria-valuenow={info.into}
          aria-label={`Level ${info.level} progress: ${info.into} of ${info.need} XP`}
        >
          <span className="profile-meter-fill" style={{ transform: `scaleX(${ratio})` }} />
          <span className="profile-meter-ticks" aria-hidden="true" />
        </div>
        <div className="profile-meta">
          <span className="profile-xp">
            {info.capped ? "MAX LEVEL" : `${formatCash(info.into)} / ${formatCash(info.need)} XP`}
          </span>
          <span className="profile-pass">Trail tier {pass.tier} · {pass.ev} EV</span>
        </div>
      </div>
      <div className="profile-wallets">
        <div className="profile-wallet profile-wallet--cash" aria-label={`Campaign Cash: ${profile.cash}`} data-testid="profile-cash">
          <CoinIcon size={20} />
          <span className="profile-wallet-num">{formatCash(profile.cash)}</span>
          <span className="profile-wallet-label">Campaign Cash</span>
        </div>
        <button
          type="button"
          className="profile-wallet profile-wallet--donor"
          aria-label={`Donor Dollars: ${profile.donorDollars}. Purchase coming soon.`}
          data-testid="profile-donor"
          onPointerEnter={undefined}
          onClick={onDonorClick}
        >
          <DonorIcon size={20} />
          <span className="profile-wallet-num">{formatCash(profile.donorDollars)}</span>
          <span className="profile-wallet-label">Donor Dollars · soon</span>
        </button>
      </div>
    </div>
  );
}
