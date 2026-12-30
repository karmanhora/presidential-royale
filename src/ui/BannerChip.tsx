import { useEffect, useState } from "react";
import { bannerDataUrl, resolveBanner } from "../data/shop";

/**
 * Run 2.14 banner surface: shows the equipped nameplate banner (SVG art with the operative's
 * name and title filled in) on every non-arena surface: loadout, locker, match intro, ultimate
 * overlay and results. Uses the same `bannerDataUrl` pipeline as the in-game nameplate, so the
 * banner is pixel-identical everywhere. Falls back to the classic ink plate when none is equipped.
 */
interface BannerChipProps {
  bannerId: string | null | undefined;
  player: string;
  title: string;
  className?: string;
  label?: string;
}

const svgCache = new Map<string, Promise<string>>();

function loadBanner(bannerId: string, player: string, title: string): Promise<string> {
  const key = `${bannerId}|${player}|${title}`;
  let pending = svgCache.get(key);
  if (!pending) {
    const banner = resolveBanner(bannerId);
    pending = banner ? bannerDataUrl(banner, player, title) : Promise.reject(new Error("no banner"));
    svgCache.set(key, pending);
    pending.catch(() => svgCache.delete(key));
  }
  return pending;
}

export function BannerChip({ bannerId, player, title, className = "", label = "Ticket banner" }: BannerChipProps) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    if (!bannerId) return;
    loadBanner(bannerId, player, title)
      .then((next) => {
        if (!cancelled) setUrl(next);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [bannerId, player, title]);

  return (
    <span
      className={`banner-chip${url ? " has-art" : " is-classic"}${className ? ` ${className}` : ""}`}
      data-testid="banner-chip"
      data-banner-id={bannerId ?? "classic"}
      aria-label={bannerId ? `${label}: ${player}` : `${label}: classic plate for ${player}`}
    >
      {url ? (
        <img src={url} alt={`${player} nameplate banner`} draggable={false} />
      ) : (
        <span className="banner-chip-classic">
          <span className="banner-chip-mark" aria-hidden="true" />
          <span className="banner-chip-name">{player}</span>
          {title ? <span className="banner-chip-title">{title}</span> : null}
        </span>
      )}
    </span>
  );
}
