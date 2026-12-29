import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import {
  SHOP_CATEGORIES,
  SHOP_SECTIONS,
  SHOP_ITEMS,
  bannerDataUrl,
  itemsInCategory,
  resolveBanner,
  shopItem,
  type ShopCategory,
  type ShopItem,
} from "../data/shop";
import { RARITY_INK, RARITY_LABEL } from "../data/rarity";
import { playSfx, unlockAudio } from "../game/audio/audio";
import { getShopPreview } from "../game/render/shopPreview";
import {
  buyItem,
  dailyRow,
  equipItem,
  equippedSlotFor,
  isEquipped,
  ownsItem,
  useProfile,
  type ProfileState,
} from "../state/profile";
import { CoinIcon, DonorIcon, formatCash } from "./Currency";
import { ComingSoonModal, Modal } from "./Modals";

interface ShopScreenProps {
  /** Candidate used for the 3D previews (and the banner sample name). */
  politicianName: string;
  /** Force a re-render key when the selected candidate changes so previews refresh. */
  candidateKey: string;
}

interface ReceiptState {
  item: ShopItem;
  balance: number;
  wasEquipped: boolean;
  serial: number;
}

const CONFETTI_COLORS = ["#c9a227", "#b3232a", "#1d4e9e", "#f3e2c0", "#241423", "#e7b54a"];

function confettiBits(serial: number): Array<{ dx: number; dy: number; rot: number; delay: number; color: string; round: boolean }> {
  const bits = [];
  for (let i = 0; i < 26; i++) {
    const angle = (i / 26) * Math.PI * 2 + serial * 0.37;
    const dist = 90 + ((i * 47 + serial * 13) % 80);
    bits.push({
      dx: Math.round(Math.cos(angle) * dist),
      dy: Math.round(Math.sin(angle) * dist * 0.72 - 30),
      rot: (i * 53) % 360,
      delay: (i % 5) * 0.02,
      color: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
      round: i % 3 === 0,
    });
  }
  return bits;
}

function RarityRibbon({ item }: { item: ShopItem }) {
  return (
    <span className={`rarity-ribbon rarity-ribbon--${item.rarity}`} style={{ "--rarity-ink": RARITY_INK[item.rarity] } as CSSProperties}>
      {RARITY_LABEL[item.rarity]}
    </span>
  );
}

function itemIcon(item: ShopItem): string {
  switch (item.category) {
    case "emotes":
      return "♪";
    case "weapon-skins":
      return "✦";
    case "suits":
      return "▣";
    case "ties":
      return "◈";
    case "hats":
      return "♛";
    case "back-bling":
      return "⚑";
    default:
      return "▰";
  }
}

function previewFor(item: ShopItem, sheets: Record<string, string>, banners: Record<string, string>): { sheet?: string; banner?: string } {
  if (item.banner) return { banner: banners[item.id] };
  return { sheet: sheets[item.id] };
}

/** Shared action cluster: BUY (opens receipt), EQUIP / EQUIPPED, or a locked note. */
function ItemActions({
  item,
  profile,
  shakeId,
  onBuy,
  onEquip,
}: {
  item: ShopItem;
  profile: ProfileState;
  shakeId: string | null;
  onBuy: (item: ShopItem) => void;
  onEquip: (item: ShopItem) => void;
}) {
  const owned = ownsItem(profile, item.id);
  const equipped = isEquipped(profile, item.id);
  const slot = equippedSlotFor(item.category);
  const priceShake = shakeId === item.id;
  if (item.premiumOnly) {
    return <span className="item-locked-note">Premium pass preview only</span>;
  }
  if (owned) {
    const canUnequip = slot !== "emote" && equipped;
    return (
      <button
        type="button"
        className={`btn-equip${equipped ? " is-equipped" : ""}`}
        data-testid={`equip-${item.id}`}
        title={canUnequip ? "Equipped. Click to take it off." : equipped ? "Equipped" : "Equip this item"}
        onClick={() => onEquip(item)}
      >
        {equipped ? "EQUIPPED" : "EQUIP"}
      </button>
    );
  }
  return (
    <button
      type="button"
      className={`btn-buy${profile.cash < item.price ? " is-short" : ""}${priceShake ? " is-shaking" : ""}`}
      data-testid={`buy-${item.id}`}
      aria-label={`Buy ${item.name} for ${item.price} Campaign Cash`}
      onClick={() => onBuy(item)}
    >
      <span className="btn-buy-price" data-testid={`price-${item.id}`}>
        <CoinIcon size={16} />
        {formatCash(item.price)}
      </span>
      <span className="btn-buy-label">BUY</span>
    </button>
  );
}

function PreviewFrame({
  item,
  sheets,
  banners,
  size = "md",
}: {
  item: ShopItem;
  sheets: Record<string, string>;
  banners: Record<string, string>;
  size?: "sm" | "md" | "lg";
}) {
  const preview = previewFor(item, sheets, banners);
  return (
    <div className={`item-preview item-preview--${size} item-preview--${item.category}`}>
      <span className="item-preview-halftone" aria-hidden="true" />
      {preview.sheet ? (
        <div
          className="shop-sheet"
          role="img"
          aria-label={`${item.name} rotating 3D preview`}
          style={{ backgroundImage: `url("${preview.sheet}")` }}
        />
      ) : preview.banner ? (
        <img className="item-banner-img" src={preview.banner} alt={`${item.name} nameplate banner`} />
      ) : (
        <div className="item-preview-fallback" aria-hidden="true">
          <span className="item-preview-glyph">{itemIcon(item)}</span>
          <span className="item-preview-spinner" />
        </div>
      )}
      <RarityRibbon item={item} />
    </div>
  );
}

export function ShopScreen({ politicianName, candidateKey }: ShopScreenProps) {
  const profile = useProfile();
  const [sheets, setSheets] = useState<Record<string, string>>({});
  const [banners, setBanners] = useState<Record<string, string>>({});
  const [confirmItem, setConfirmItem] = useState<ShopItem | null>(null);
  const [receipt, setReceipt] = useState<ReceiptState | null>(null);
  const [shakeId, setShakeId] = useState<string | null>(null);
  const [flashId, setFlashId] = useState<string | null>(null);
  const [donorModal, setDonorModal] = useState(false);
  const shakeTimer = useRef<number | null>(null);
  const flashTimer = useRef<number | null>(null);
  const receiptSerial = useRef(0);

  const rally = useMemo(() => dailyRow(), []);

  // 3D previews: baked turntable sprite sheets from the real operative, gun and emote GLBs.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      // Emotes first (most visible), then suits, skins, ties, hats, back bling; one renderer at a time.
      const order = [...SHOP_ITEMS].sort((a, b) => {
        const rank = (c: ShopCategory) =>
          c === "emotes" ? 0 : c === "suits" ? 1 : c === "weapon-skins" ? 2 : c === "ties" ? 3 : c === "hats" ? 4 : c === "back-bling" ? 5 : 6;
        return rank(a.category) - rank(b.category);
      });
      for (const item of order) {
        if (cancelled) return;
        if (item.banner) continue;
        try {
          const { getPolitician } = await import("../data/roster");
          const politician = getPolitician(candidateKey);
          const url = await getShopPreview(item, politician);
          if (!cancelled && url) setSheets((prev) => ({ ...prev, [item.id]: url }));
        } catch {
          // The card keeps its glyph fallback.
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [candidateKey]);

  // Banner artwork: delivered SVGs with the sample name and title filled in.
  useEffect(() => {
    let cancelled = false;
    const run = async () => {
      for (const item of SHOP_ITEMS) {
        if (!item.banner || cancelled) continue;
        const def = resolveBanner(item.id);
        if (!def) continue;
        try {
          const url = await bannerDataUrl(def, politicianName.toUpperCase(), "STAFFER");
          if (!cancelled) setBanners((prev) => ({ ...prev, [item.id]: url }));
        } catch {
          // The card keeps its glyph fallback.
        }
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [politicianName]);

  useEffect(
    () => () => {
      if (shakeTimer.current !== null) window.clearTimeout(shakeTimer.current);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
    },
    [],
  );

  const triggerShake = useCallback((itemId: string) => {
    playSfx("uiDeny");
    setShakeId(itemId);
    if (shakeTimer.current !== null) window.clearTimeout(shakeTimer.current);
    shakeTimer.current = window.setTimeout(() => {
      shakeTimer.current = null;
      setShakeId(null);
    }, 520);
  }, []);

  const handleBuy = useCallback(
    (item: ShopItem) => {
      unlockAudio();
      if (item.premiumOnly) {
        playSfx("uiDeny");
        return;
      }
      if (ownsItem(profile, item.id)) return;
      if (profile.cash < item.price) {
        triggerShake(item.id);
        return;
      }
      playSfx("uiStamp");
      setConfirmItem(item);
    },
    [profile, triggerShake],
  );

  const handleConfirm = useCallback(() => {
    if (!confirmItem) return;
    const result = buyItem(confirmItem.id);
    if (!result.ok) {
      setConfirmItem(null);
      triggerShake(confirmItem.id);
      return;
    }
    receiptSerial.current += 1;
    playSfx("uiBuy");
    if (confirmItem.rarity === "legendary") playSfx("uiLegendary");
    setConfirmItem(null);
    setReceipt({ item: confirmItem, balance: result.balance, wasEquipped: false, serial: receiptSerial.current });
  }, [confirmItem, triggerShake]);

  const handleEquip = useCallback(
    (item: ShopItem) => {
      unlockAudio();
      const wasEquipped = isEquipped(profile, item.id);
      const ok = equipItem(item.id);
      if (!ok) return;
      playSfx(wasEquipped ? "uiSelect" : "uiEquip");
      setFlashId(item.id);
      if (flashTimer.current !== null) window.clearTimeout(flashTimer.current);
      flashTimer.current = window.setTimeout(() => {
        flashTimer.current = null;
        setFlashId(null);
      }, 650);
    },
    [profile],
  );

  const handleEquipFromReceipt = useCallback(() => {
    if (!receipt) return;
    equipItem(receipt.item.id);
    playSfx("uiEquip");
    setReceipt(null);
  }, [receipt]);

  const actionProps = { profile, shakeId, onBuy: handleBuy, onEquip: handleEquip };
  const previewProps = { sheets, banners };

  const emotes = itemsInCategory("emotes");
  const skins = itemsInCategory("weapon-skins");
  const suits = itemsInCategory("suits");
  const ties = itemsInCategory("ties");
  const hats = itemsInCategory("hats");
  const backBlings = itemsInCategory("back-bling");
  const bannerItems = itemsInCategory("banners");
  // Run 2.8: trail and knockout-effect cosmetics (starter item is owned from the first launch).
  const trailItems = itemsInCategory("trails");
  const koItems = itemsInCategory("ko");
  const equippableSuitName = profile.equipped.suit ? shopItem(profile.equipped.suit)?.name ?? null : null;

  return (
    <main className="shop" data-testid="shop-screen">
      <header className="shop-hero">
        <div className="shop-hero-copy">
          <p className="micro-label">Loadout · Shop counter · Est. every rally</p>
          <h2 className="shop-title">The Campaign Store</h2>
          <p className="shop-lede">
            Every item is cosmetic and priced in Campaign Cash you earn by playing. No stat changes,
            no loot boxes, no real money.
          </p>
        </div>
        <div className="shop-hero-wallet">
          <div className="shop-wallet-main" data-testid="shop-cash">
            <span className="micro-label">Your Campaign Cash</span>
            <span className="shop-wallet-figure">
              <CoinIcon size={30} />
              {formatCash(profile.cash)}
            </span>
            <span className="shop-wallet-sub">
              {rally.length} items on today&apos;s rally · {profile.owned.length} owned
            </span>
          </div>
          <button type="button" className="shop-wallet-donor" onClick={() => setDonorModal(true)}>
            <DonorIcon size={22} />
            <span>
              <strong>{formatCash(profile.donorDollars)} Donor Dollars</strong>
              <em>PREMIUM · COMING SOON</em>
            </span>
          </button>
        </div>
      </header>

      <nav className="shop-nav" aria-label="Shop categories">
        {SHOP_SECTIONS.map((section, index) => (
          <a key={section.id} href={`#shop-${section.id}`} onClick={() => playSfx("uiHover")}>
            <span className="shop-nav-no">{String(index + 1).padStart(2, "0")}</span>
            {section.label}
          </a>
        ))}
      </nav>

      <section className="rally-board" aria-labelledby="rally-heading">
        <div className="rally-banner">
          <span className="rally-star" aria-hidden="true">★</span>
          <div>
            <h3 id="rally-heading" className="rally-title">
              Today&apos;s Rally
            </h3>
            <p className="rally-sub">Three featured items · rotates at midnight · same for everyone</p>
          </div>
          <span className="rally-star" aria-hidden="true">★</span>
        </div>
        <div className="rally-row">
          {rally.map((item, index) => (
            <article key={item.id} className={`rally-card rally-card--${index}${flashId === item.id ? " is-flash" : ""}`} data-testid={`rally-card-${item.id}`}>
              <span className="rally-card-index" aria-hidden="true">
                {String(index + 1).padStart(2, "0")}
              </span>
              <PreviewFrame item={item} size="sm" {...previewProps} />
              <div className="rally-card-copy">
                <p className="rally-card-cat">{SHOP_CATEGORIES.find((c) => c.id === item.category)?.label}</p>
                <h4 className="rally-card-name">{item.name}</h4>
                <p className="rally-card-blurb">{item.blurb}</p>
                <div className="rally-card-foot">
                  <ItemActions item={item} {...actionProps} />
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="shop-emotes" className="shop-section shop-section--emotes" aria-labelledby="shop-emotes-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">01</span>
          <div>
            <h3 id="shop-emotes-heading" className="shop-section-title">Emotes</h3>
            <p className="shop-section-kicker">Taunt wheel · press T in a match, then 1-8 or click a wedge</p>
          </div>
        </header>
        <div className="emote-placards">
          {emotes.map((item) => (
            <article key={item.id} className={`placard placard--${item.rarity}${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
              <span className="placard-pin" aria-hidden="true" />
              <PreviewFrame item={item} size="md" {...previewProps} />
              <div className="placard-body">
                <h4 className="placard-name">{item.name}</h4>
                <p className="placard-blurb">{item.blurb}</p>
                <p className="placard-note">{item.note}</p>
              </div>
              <footer className="placard-foot">
                {!ownsItem(profile, item.id) ? (
                  <span className="price-tag" data-testid={`tag-price-${item.id}`}>
                    <CoinIcon size={18} />
                    {formatCash(item.price)}
                  </span>
                ) : (
                  <span className="price-tag price-tag--owned">In your folder</span>
                )}
                <ItemActions item={item} {...actionProps} />
              </footer>
            </article>
          ))}
        </div>
      </section>

      <section id="shop-weapon-skins" className="shop-section shop-section--skins" aria-labelledby="shop-skins-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">02</span>
          <div>
            <h3 id="shop-skins-heading" className="shop-section-title">Weapon Skins</h3>
            <p className="shop-section-kicker">Finish only · no stat change · Campaign Camo follows your party</p>
          </div>
        </header>
        <div className="armory-list">
          {skins.map((item) => (
            <article key={item.id} className={`armory-card armory-card--${item.rarity}${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
              <div className="armory-plate">
                <span className="armory-serial" aria-hidden="true">FINISH / {item.skinKey?.toUpperCase()}</span>
                <PreviewFrame item={item} size="lg" {...previewProps} />
              </div>
              <div className="armory-copy">
                <div className="armory-head">
                  <h4 className="armory-name">{item.name}</h4>
                  <span className="armory-price">
                    <CoinIcon size={20} />
                    {formatCash(item.price)}
                  </span>
                </div>
                <p className="armory-blurb">{item.blurb}</p>
                <p className="armory-note">{item.note}</p>
                <div className="armory-foot">
                  <ItemActions item={item} {...actionProps} />
                </div>
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="shop-suits" className="shop-section shop-section--suits" aria-labelledby="shop-suits-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">03</span>
          <div>
            <h3 id="shop-suits-heading" className="shop-section-title">Suits &amp; Ties</h3>
            <p className="shop-section-kicker">
              Wardrobe rack · team tie and armband rules still apply in a match
              {equippableSuitName ? ` · wearing ${equippableSuitName}` : " · wearing the default navy"}
            </p>
          </div>
        </header>
        <div className="rack">
          {suits.map((item) => (
            <article key={item.id} className={`rack-tag rack-tag--${item.rarity}${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
              <span className="rack-hook" aria-hidden="true" />
              <div className="rack-swatch" aria-hidden="true">
                <span style={{ background: item.suit?.colors.SUIT }} />
                <span style={{ background: item.suit?.colors.LEGS ?? item.suit?.colors.SUIT }} />
              </div>
              <PreviewFrame item={item} size="lg" {...previewProps} />
              <div className="rack-copy">
                <h4 className="rack-name">{item.name}</h4>
                <p className="rack-blurb">{item.blurb}</p>
                <p className="rack-note">{item.note}</p>
              </div>
              <footer className="rack-foot">
                {!ownsItem(profile, item.id) && (
                  <span className="price-tag">
                    <CoinIcon size={17} />
                    {formatCash(item.price)}
                  </span>
                )}
                <ItemActions item={item} {...actionProps} />
              </footer>
            </article>
          ))}
        </div>
        <aside id="shop-ties" className="tie-rail" aria-labelledby="shop-ties-heading">
          <div className="tie-rail-label">
            <h4 id="shop-ties-heading">Neckwear</h4>
            <p>Pattern on the centre line. The tie base stays your party colour.</p>
          </div>
          <div className="tie-strip">
            {ties.map((item) => (
              <article key={item.id} className={`tie-card${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
                <PreviewFrame item={item} size="sm" {...previewProps} />
                <div className="tie-copy">
                  <h5 className="tie-name">{item.name}</h5>
                  <p className="tie-blurb">{item.blurb}</p>
                </div>
                <ItemActions item={item} {...actionProps} />
              </article>
            ))}
          </div>
        </aside>
      </section>

      <section id="shop-hats" className="shop-section shop-section--accessories" aria-labelledby="shop-hats-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">04</span>
          <div>
            <h3 id="shop-hats-heading" className="shop-section-title">Hats &amp; Back Bling</h3>
            <p className="shop-section-kicker">Headwear and back racks · team colours on every piece · visible in previews and in a match</p>
          </div>
        </header>
        <aside id="shop-hats-rail" className="tie-rail accessory-rail" aria-labelledby="shop-hats-sub">
          <div className="tie-rail-label">
            <h4 id="shop-hats-sub">Headwear</h4>
            <p>Hats ride the Head bone and paint in your party colours.</p>
          </div>
          <div className="tie-strip accessory-strip">
            {hats.map((item) => (
              <article key={item.id} className={`tie-card accessory-card${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
                <PreviewFrame item={item} size="sm" {...previewProps} />
                <div className="tie-copy">
                  <h5 className="tie-name">{item.name}</h5>
                  <p className="tie-blurb">{item.blurb}</p>
                </div>
                <ItemActions item={item} {...actionProps} />
              </article>
            ))}
          </div>
        </aside>
        <aside id="shop-bling-rail" className="tie-rail accessory-rail" aria-labelledby="shop-bling-sub">
          <div className="tie-rail-label">
            <h4 id="shop-bling-sub">Back Bling</h4>
            <p>Back racks ride the Chest bone with team trim.</p>
          </div>
          <div className="tie-strip accessory-strip">
            {backBlings.map((item) => (
              <article key={item.id} className={`tie-card accessory-card${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
                <PreviewFrame item={item} size="sm" {...previewProps} />
                <div className="tie-copy">
                  <h5 className="tie-name">{item.name}</h5>
                  <p className="tie-blurb">{item.blurb}</p>
                </div>
                <ItemActions item={item} {...actionProps} />
              </article>
            ))}
          </div>
        </aside>
      </section>

      <section id="shop-banners" className="shop-section shop-section--banners" aria-labelledby="shop-banners-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">05</span>
          <div>
            <h3 id="shop-banners-heading" className="shop-section-title">Nameplate Banners</h3>
            <p className="shop-section-kicker">Your name, your title, your plate in the knockout feed</p>
          </div>
        </header>
        <div className="banner-shelf">
          {bannerItems.map((item) => (
            <article key={item.id} className={`banner-row${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
              <PreviewFrame item={item} size="md" {...previewProps} />
              <div className="banner-copy">
                <div className="banner-head">
                  <h4 className="banner-name">{item.name}</h4>
                  <span className="banner-price">
                    <CoinIcon size={18} />
                    {formatCash(item.price)}
                  </span>
                </div>
                <p className="banner-blurb">{item.blurb}</p>
              </div>
              <div className="banner-action">
                <ItemActions item={item} {...actionProps} />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="shop-trails" className="shop-section shop-section--trails" aria-labelledby="shop-trails-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">
            06
          </span>
          <div>
            <h3 id="shop-trails-heading" className="shop-section-title">
              Trails
            </h3>
            <p className="shop-section-kicker">A ribbon behind every sprint and slide · cosmetic only · equip in the Locker</p>
          </div>
        </header>
        <div className="emote-placards">
          {trailItems.map((item) => (
            <article key={item.id} className={`placard placard--${item.rarity}${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
              <span className="placard-pin" aria-hidden="true" />
              <div className="placard-body">
                <h4 className="placard-name">{item.name}</h4>
                <p className="placard-blurb">{item.blurb}</p>
                <p className="placard-note">{item.note}</p>
              </div>
              <footer className="placard-foot">
                {!ownsItem(profile, item.id) ? (
                  <span className="price-tag" data-testid={`tag-price-${item.id}`}>
                    <CoinIcon size={18} />
                    {formatCash(item.price)}
                  </span>
                ) : (
                  <span className="price-tag price-tag--owned">In your folder</span>
                )}
                <ItemActions item={item} {...actionProps} />
              </footer>
            </article>
          ))}
        </div>
      </section>

      <section id="shop-ko" className="shop-section shop-section--ko" aria-labelledby="shop-ko-heading">
        <header className="shop-section-head">
          <span className="shop-section-no" aria-hidden="true">
            07
          </span>
          <div>
            <h3 id="shop-ko-heading" className="shop-section-title">
              KO Effects
            </h3>
            <p className="shop-section-kicker">The burst on every knockout you score · cosmetic only · equip in the Locker</p>
          </div>
        </header>
        <div className="emote-placards">
          {koItems.map((item) => (
            <article key={item.id} className={`placard placard--${item.rarity}${flashId === item.id ? " is-flash" : ""}`} data-testid={`shop-item-${item.id}`}>
              <span className="placard-pin" aria-hidden="true" />
              <div className="placard-body">
                <h4 className="placard-name">{item.name}</h4>
                <p className="placard-blurb">{item.blurb}</p>
                <p className="placard-note">{item.note}</p>
              </div>
              <footer className="placard-foot">
                {!ownsItem(profile, item.id) ? (
                  <span className="price-tag" data-testid={`tag-price-${item.id}`}>
                    <CoinIcon size={18} />
                    {formatCash(item.price)}
                  </span>
                ) : (
                  <span className="price-tag price-tag--owned">In your folder</span>
                )}
                <ItemActions item={item} {...actionProps} />
              </footer>
            </article>
          ))}
        </div>
      </section>

      <footer className="ticker-tape" aria-hidden="true">
        <div className="ticker-track">
          {[0, 1].map((copy) => (
            <span className="ticker-copy" key={copy}>
              CAMPAIGN CASH ONLY ★ NO PAY TO WIN ★ NO LOOT BOXES ★ NO REAL-MONEY LINKS ★ COSMETICS ONLY ★
              EVERY PRICE FIXED ★ TODAY&apos;S RALLY ROTATES AT MIDNIGHT ★ SUITS AND TIES ARE LOADOUT ACCENTS ONLY ★
            </span>
          ))}
        </div>
      </footer>

      <Modal
        open={confirmItem !== null}
        onClose={() => setConfirmItem(null)}
        labelledBy="confirm-title"
        className="receipt-card receipt-card--confirm"
      >
        {confirmItem && (
          <>
            <header className="receipt-head">
              <p className="micro-label">Campaign Store · Order slip</p>
              <h2 id="confirm-title" className="receipt-title">
                Confirm purchase
              </h2>
            </header>
            <div className="receipt-preview">
              <PreviewFrame item={confirmItem} size="md" {...previewProps} />
              <div>
                <p className="receipt-item-name">{confirmItem.name}</p>
                <p className="receipt-item-blurb">{confirmItem.blurb}</p>
                <p className="receipt-item-note">{confirmItem.note}</p>
              </div>
            </div>
            <dl className="receipt-lines">
              <div>
                <dt>Price</dt>
                <dd>
                  <CoinIcon size={16} /> {formatCash(confirmItem.price)} Campaign Cash
                </dd>
              </div>
              <div>
                <dt>Balance now</dt>
                <dd>{formatCash(profile.cash)} Campaign Cash</dd>
              </div>
              <div>
                <dt>Balance after</dt>
                <dd>{formatCash(profile.cash - confirmItem.price)} Campaign Cash</dd>
              </div>
            </dl>
            <p className="receipt-fine">Cosmetic only. No stats change. All sales are final at this rally.</p>
            <footer className="receipt-foot">
              <button type="button" className="btn-ghost" onClick={() => setConfirmItem(null)}>
                Cancel
              </button>
              <button type="button" className="btn-ink" data-testid="confirm-buy" onClick={handleConfirm}>
                Pay {formatCash(confirmItem.price)} CC
              </button>
            </footer>
          </>
        )}
      </Modal>

      <Modal open={receipt !== null} onClose={() => setReceipt(null)} labelledBy="receipt-title" className="receipt-card receipt-card--paid">
        {receipt && (
          <>
            <div className="receipt-confetti" aria-hidden="true" data-testid="receipt-confetti">
              {confettiBits(receipt.serial).map((bit, index) => (
                <span
                  key={index}
                  style={
                    {
                      "--dx": `${bit.dx}px`,
                      "--dy": `${bit.dy}px`,
                      "--rot": `${bit.rot}deg`,
                      "--delay": `${bit.delay}s`,
                      "--bit": bit.color,
                      borderRadius: bit.round ? "50%" : "2px",
                    } as CSSProperties
                  }
                />
              ))}
            </div>
            <header className="receipt-head">
              <p className="micro-label">Campaign Store · Receipt #{String(receipt.serial).padStart(4, "0")}</p>
              <h2 id="receipt-title" className="receipt-title">
                {receipt.item.name}
              </h2>
            </header>
            <div className="receipt-preview">
              <PreviewFrame item={receipt.item} size="sm" {...previewProps} />
              <div>
                <p className="receipt-item-blurb">{receipt.item.blurb}</p>
                <p className="receipt-item-note">{receipt.item.note}</p>
              </div>
            </div>
            <dl className="receipt-lines">
              <div>
                <dt>Paid with</dt>
                <dd>Campaign Cash</dd>
              </div>
              <div>
                <dt>Amount</dt>
                <dd>
                  <CoinIcon size={16} /> {formatCash(receipt.item.price)} CC
                </dd>
              </div>
              <div>
                <dt>Balance</dt>
                <dd>{formatCash(receipt.balance)} CC</dd>
              </div>
            </dl>
            <div className="receipt-stamp" aria-hidden="true" data-testid="paid-stamp">
              PAID
            </div>
            <footer className="receipt-foot">
              <button type="button" className="btn-ghost" onClick={() => setReceipt(null)}>
                Keep browsing
              </button>
              <button type="button" className="btn-gold" data-testid="receipt-equip" onClick={handleEquipFromReceipt}>
                Equip now
              </button>
            </footer>
          </>
        )}
      </Modal>

      <ComingSoonModal open={donorModal} onClose={() => setDonorModal(false)} variant="donor" />
    </main>
  );
}

