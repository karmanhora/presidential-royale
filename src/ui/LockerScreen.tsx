import { useMemo, useRef, useState } from "react";
import { DEFAULT_EMOTE } from "../data/emotes";
import type { Politician } from "../data/roster";
import {
  SHOP_CATEGORIES,
  itemsInCategory,
  type ShopCategory,
  type ShopItem,
} from "../data/shop";
import { playSfx, unlockAudio } from "../game/audio/audio";
import { resolveAppliedCosmetics } from "../game/cosmetics/apply";
import type { MeleeSkinId, WeaponId } from "../game/weapons";
import { levelFromXp } from "../data/economy";
import { clearSlot, equipItem, equippedSlotFor, useProfile } from "../state/profile";
import { BannerChip } from "./BannerChip";
import { InspectStage, type InspectController } from "./InspectStage";
import { WeaponPreview } from "./WeaponPreview";

interface LockerScreenProps {
  politician: Politician;
  primary: WeaponId;
  melee: MeleeSkinId;
}

/** Short category label for the Locker tabs (Shop = buy, Locker = equip). */
const LOCKER_LABEL: Record<ShopCategory, string> = {
  emotes: "Emote",
  "weapon-skins": "Skin",
  suits: "Suit",
  ties: "Tie",
  hats: "Hat",
  "back-bling": "Back",
  banners: "Banner",
  trails: "Trail",
  ko: "KO",
};

function slotLabel(category: ShopCategory): string {
  switch (category) {
    case "emotes":
      return "Emote";
    case "weapon-skins":
      return "Weapon skin";
    case "suits":
      return "Suit";
    case "ties":
      return "Tie";
    case "hats":
      return "Hat";
    case "back-bling":
      return "Back bling";
    case "banners":
      return "Banner";
    case "trails":
      return "Trail";
    case "ko":
      return "KO effect";
  }
}

function itemSwatch(item: ShopItem, team: "red" | "blue"): string {
  switch (item.category) {
    case "weapon-skins":
      return "linear-gradient(135deg, #2a2a2e, #6b6b72 55%, #d9d2c2)";
    case "suits":
      return team === "red" ? "linear-gradient(135deg, #4a1116, #8f2028)" : "linear-gradient(135deg, #0e1f3f, #1f4287)";
    case "ties":
      return "repeating-linear-gradient(45deg, #f4e6c8, #f4e6c8 6px, #b3232a 6px, #b3232a 12px)";
    case "hats":
      return "linear-gradient(135deg, #1b1b20, #4b4b55)";
    case "back-bling":
      return "linear-gradient(135deg, #5a3d22, #b98a52)";
    case "banners":
      return "linear-gradient(135deg, #f2e5c6, #d9c08a)";
    case "emotes":
      return "linear-gradient(135deg, #ffe08a, #ff9f43)";
    case "trails":
      return item.trail === "stardust"
        ? "linear-gradient(135deg, #bfe6ff, #6f8dff)"
        : item.trail === "sparkler"
          ? "linear-gradient(135deg, #ffd76a, #ff8a3d)"
          : item.trail === "rally-ribbon"
            ? "linear-gradient(135deg, #ff2d3a, #ffd23f, #2f74ff)"
            : "linear-gradient(135deg, #ffd23f, #ff5ba6 50%, #36e0cf)";
    case "ko":
      return item.ko === "gold-burst"
        ? "radial-gradient(circle, #fff1a8, #e09a12 70%, #5a3a04)"
        : item.ko === "fireworks"
          ? "radial-gradient(circle, #ff5ba6, #36e0cf 55%, #1c1f3a)"
          : item.ko === "gavel"
            ? "radial-gradient(circle, #c99355, #5a3a1c 75%)"
            : "radial-gradient(circle, #fff6e4, #ffd23f 60%, #c9821a)";
  }
}

/**
 * Run 2.8 LOCKER: every owned cosmetic by category, with equip / unequip and a live 3D
 * preview of the operative wearing the current loadout. The Shop buys; the Locker equips.
 */
export function LockerScreen({ politician, primary, melee }: LockerScreenProps) {
  const profile = useProfile();
  const [category, setCategory] = useState<ShopCategory>("suits");
  const inspectRef = useRef<InspectController | null>(null);
  const applied = useMemo(
    () => resolveAppliedCosmetics(profile.equipped, politician.team),
    [profile.equipped, politician.team],
  );
  const items = itemsInCategory(category);
  const slot = equippedSlotFor(category);
  const equippedId = profile.equipped[slot];
  const ownedCount = items.filter((item) => profile.owned.includes(item.id)).length;

  const handleItemClick = (item: ShopItem) => {
    unlockAudio();
    const owned = profile.owned.includes(item.id);
    if (!owned) {
      playSfx("uiDeny");
      return;
    }
    if (equippedId === item.id) {
      // Second click on an equipped item takes it off. The emote slot always keeps one wheel
      // emote, so taking an emote off resets the slot to the default Rally Dance (which itself
      // stays on the wheel and cannot be removed).
      if (slot === "emote" && item.id === DEFAULT_EMOTE) return;
      clearSlot(category);
      playSfx("uiEquip");
      return;
    }
    equipItem(item.id);
    playSfx("uiEquip");
  };

  const handleUnequip = () => {
    unlockAudio();
    if (clearSlot(category)) playSfx("uiEquip");
    else playSfx("uiDeny");
  };

  return (
    <main className="locker-body" data-testid="locker-screen">
      <div className="locker-column">
        <section className="loadout-section locker-section">
          <div className="section-head">
            <span className="section-no" aria-hidden="true">
              04
            </span>
            <h2 id="locker-heading">Locker</h2>
          </div>
          <p className="locker-intro">
            Your owned cosmetics. <strong>Shop buys</strong>, <strong>Locker equips</strong>: pick a category,
            then tap an owned item to equip it. Tap the equipped item again (or Unequip) to take it off.
            The emote slot always keeps one wheel emote, so unequipping an emote resets it to Rally Dance.
          </p>
          <div className="locker-cats" role="tablist" aria-label="Locker categories">
            {SHOP_CATEGORIES.map((entry) => {
              const selected = entry.id === category;
              const catItems = itemsInCategory(entry.id);
              const owned = catItems.filter((item) => profile.owned.includes(item.id)).length;
              return (
                <button
                  key={entry.id}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  className={`locker-cat${selected ? " is-selected" : ""}`}
                  data-testid={`locker-cat-${entry.id}`}
                  onPointerEnter={() => playSfx("uiHover")}
                  onClick={() => {
                    unlockAudio();
                    playSfx("uiSelect");
                    setCategory(entry.id);
                  }}
                >
                  <span className="locker-cat-label">{LOCKER_LABEL[entry.id]}</span>
                  <span className="locker-cat-count" aria-hidden="true">
                    {owned}/{catItems.length}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="locker-cat-head">
            <div>
              <p className="locker-cat-title">{slotLabel(category)}</p>
              <p className="locker-cat-sub">
                {ownedCount} of {items.length} owned · equipped:{" "}
                <strong>{equippedId ? (items.find((i) => i.id === equippedId)?.name ?? equippedId) : "none"}</strong>
              </p>
            </div>
            <button
              type="button"
              className="locker-unequip"
              data-testid="locker-unequip"
              disabled={!equippedId || (slot === "emote" && equippedId === DEFAULT_EMOTE)}
              title={
                slot === "emote"
                  ? equippedId === DEFAULT_EMOTE
                    ? "Rally Dance is the default emote and stays on the wheel"
                    : "Reset the emote slot to Rally Dance"
                  : "Take this item off"
              }
              onClick={handleUnequip}
            >
              Unequip
            </button>
          </div>

          <div className="locker-grid" role="list" aria-label={`${slotLabel(category)} items`}>
            {items.map((item) => {
              const owned = profile.owned.includes(item.id);
              const equipped = equippedId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="listitem"
                  className={`locker-card rarity-${item.rarity}${equipped ? " is-equipped" : ""}${owned ? "" : " is-locked"}`}
                  data-testid={`locker-item-${item.id}`}
                  data-owned={owned ? "true" : "false"}
                  data-equipped={equipped ? "true" : "false"}
                  aria-pressed={equipped}
                  title={owned ? item.blurb : `${item.blurb} — buy it in the Shop`}
                  onPointerEnter={() => playSfx("uiHover")}
                  onClick={() => handleItemClick(item)}
                >
                  <span className="locker-swatch" style={{ background: itemSwatch(item, politician.team) }} aria-hidden="true">
                    {item.category === "ko" ? "KO" : item.category === "trails" ? "≋" : item.name.charAt(0)}
                  </span>
                  <span className="locker-card-copy">
                    <span className="locker-card-name">{item.name}</span>
                    <span className="locker-card-meta">
                      <span className={`rarity-chip rarity-chip--${item.rarity}`}>{item.rarity}</span>
                      {!owned && <span className="locker-locked-tag">In Shop · {item.price} CC</span>}
                    </span>
                    <span className="locker-card-state">
                      {equipped
                        ? slot === "emote" && item.id === DEFAULT_EMOTE
                          ? "Default · always on the wheel"
                          : slot === "emote"
                            ? "Equipped · click to reset to Rally Dance"
                            : "Equipped · click to unequip"
                        : owned
                          ? "Owned · click to equip"
                          : "Not owned yet"}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          {(category === "weapon-skins" || category === "trails" || category === "ko") && (
            <div className="locker-weapon-row">
              <WeaponPreview weaponId={primary} team={politician.team} className="weapon-preview--locker" alt="Equipped primary weapon render" />
              <p className="locker-weapon-note">
                Skin, trail and KO effects show on your operative in the live preview and in the arena. Cosmetic only —
                no stat change.
              </p>
            </div>
          )}
        </section>
      </div>

      <aside className="locker-stage-card" aria-label="Live 3D preview of equipped cosmetics">
        <div className="locker-stage-head">
          <p className="micro-label">Live 3D preview</p>
          <p className="locker-stage-name">{politician.name}</p>
          <BannerChip
            bannerId={profile.equipped.banner}
            player={politician.lastName.toUpperCase()}
            title={levelFromXp(profile.xp).title}
            label="Equipped banner"
            className="locker-banner"
          />
        </div>
        <div className="locker-stage-wrap">
          <InspectStage
            politician={politician}
            primary={primary}
            melee={melee}
            cosmetics={applied}
            controllerRef={inspectRef}
          />
        </div>
        <ul className="locker-equipped-list" aria-label="Currently equipped">
          {SHOP_CATEGORIES.map((entry) => {
            const id = profile.equipped[equippedSlotFor(entry.id)];
            const name = id ? itemsInCategory(entry.id).find((item) => item.id === id)?.name ?? id : "—";
            return (
              <li key={entry.id} className={id ? "is-on" : ""}>
                <span>{LOCKER_LABEL[entry.id]}</span>
                <strong>{name}</strong>
              </li>
            );
          })}
        </ul>
      </aside>
    </main>
  );
}
