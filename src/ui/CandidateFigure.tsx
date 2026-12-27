import type { Politician } from "../data/roster";

interface CandidateFigureProps {
  politician: Politician;
}

/**
 * A flat paper-cut parody mascot in an oversized suit, holding a toy blaster.
 * Exaggerated cartoon geometry only: no traced or realistic likeness.
 */
export function CandidateFigure({ politician }: CandidateFigureProps) {
  const { figure, name, party } = politician;
  const suitClass = figure.suit === "team" ? "fig-suit" : "fig-suit-ink";
  const suitDeepClass = figure.suit === "team" ? "fig-suit-deep" : "fig-suit-ink-deep";
  const hasShades = figure.accessory === "shades";
  const hasSash = figure.accessory === "sash";
  const hasMike = figure.accessory === "mike";
  const longTie = figure.tieStyle === "long";
  const stripedTie = figure.tieStyle === "striped";

  return (
    <svg
      className="candidate-svg"
      viewBox="0 0 480 560"
      role="img"
      aria-label={`Stylized cartoon parody figure of ${name} (${party}) holding a toy blaster`}
    >
      {/* Ground shadow */}
      <ellipse className="fig-shadow" cx="236" cy="526" rx="158" ry="21" />

      {/* Legs and shoes */}
      <g className="fig-legs">
        <path className={`${suitDeepClass}`} d="M176 368 L226 368 L224 486 Q202 504 174 490 Z" />
        <path className={`${suitDeepClass}`} d="M234 368 L286 368 L288 488 Q260 506 232 488 Z" />
        <rect className="fig-ink" x="162" y="484" width="76" height="27" rx="13" />
        <rect className="fig-ink" x="230" y="486" width="82" height="27" rx="13" />
        <rect className="fig-trim" x="166" y="504" width="68" height="7" rx="3.5" />
        <rect className="fig-trim" x="234" y="506" width="74" height="7" rx="3.5" />
      </g>

      {/* Left arm down (hidden behind torso). O'Bama uses a raised mic arm instead. */}
      {!hasMike && (
        <g>
          <path d="M180 238 Q142 300 154 384" className="fig-arm" />
          <circle cx="156" cy="398" r="20" className="fig-skin" />
        </g>
      )}

      {/* Jacket */}
      <path className={suitClass} d="M168 214 Q236 188 304 214 L324 382 Q236 408 150 382 Z" />
      {/* Shirt */}
      <path className="fig-trim" d="M208 204 L264 204 L238 292 Z" />
      {/* Lapels */}
      <path className={suitDeepClass} d="M196 206 L232 248 L202 306 L176 232 Z" />
      <path className={suitDeepClass} d="M278 206 L242 248 L272 306 L298 232 Z" />

      {/* Tie */}
      {longTie ? (
        <g>
          <path className="fig-tie-team" d="M226 214 L250 214 L253 232 L224 232 Z" />
          <path className="fig-tie-team" d="M222 232 L254 232 L264 348 L254 468 L237 486 L219 468 L211 348 Z" />
          <path className="fig-tie-stripe" d="M217 300 L258 282 L260 294 L216 313 Z" />
          <path className="fig-tie-stripe" d="M212 386 L262 366 L263 378 L212 399 Z" />
          <path className="fig-tie-stripe" d="M220 452 L255 438 L255 449 L221 463 Z" />
        </g>
      ) : stripedTie ? (
        <g>
          <path className="fig-tie-deep" d="M226 214 L250 214 L253 232 L224 232 Z" />
          <path className="fig-tie-deep" d="M222 232 L254 232 L260 328 L238 358 L214 328 Z" />
          <path className="fig-tie-stripe" d="M215 278 L259 264 L260 275 L214 290 Z" />
          <path className="fig-tie-stripe" d="M213 318 L260 303 L261 314 L214 330 Z" />
        </g>
      ) : (
        <g>
          <path className={figure.accessory === "mike" ? "fig-tie-deep" : "fig-tie-trim"} d="M226 214 L250 214 L253 232 L224 232 Z" />
          <path className={figure.accessory === "mike" ? "fig-tie-deep" : "fig-tie-trim"} d="M222 232 L254 232 L259 320 L238 348 L216 320 Z" />
          {figure.accessory === "mike" && (
            <>
              <path className="fig-tie-stripe" d="M216 272 L258 260 L259 270 L215 283 Z" />
              <path className="fig-tie-stripe" d="M215 312 L260 298 L261 308 L216 323 Z" />
            </>
          )}
        </g>
      )}

      {/* "Mission Accomplished" sash (Shrub) */}
      {hasSash && (
        <g transform="rotate(25 238 304)">
          <rect className="fig-ink" x="162" y="282" width="152" height="38" rx="5" />
          <rect className="fig-trim" x="166" y="286" width="144" height="30" rx="3" />
          <text className="fig-sash-text" x="238" y="306" textAnchor="middle">
            MISSION ACCOMPLISHED
          </text>
        </g>
      )}

      {/* Lapel pin */}
      <circle cx="287" cy="270" r="9" className="fig-trim" />
      <circle cx="287" cy="270" r="4" className="fig-ink" />

      {/* Right arm and blaster */}
      <g>
        <path d="M296 238 Q344 280 354 332" className="fig-arm" />
        <g transform="translate(354 326) rotate(-14)">
          <rect className="fig-blaster-body" x="-64" y="-8" width="46" height="31" rx="9" />
          <rect className="fig-blaster-team" x="-55" y="-2" width="27" height="8" rx="4" />
          <rect className="fig-blaster-body" x="-24" y="-23" width="110" height="48" rx="11" />
          <rect className="fig-blaster-body" x="8" y="-39" width="54" height="16" rx="7" />
          <circle className="fig-blaster-trim" cx="52" cy="-31" r="5.5" />
          <rect className="fig-blaster-team" x="2" y="-7" width="42" height="11" rx="5.5" />
          <rect className="fig-blaster-trim" x="82" y="-14" width="64" height="25" rx="8" />
          <rect className="fig-blaster-team" x="140" y="-21" width="19" height="39" rx="6" />
          <rect className="fig-blaster-body" x="159" y="-11" width="9" height="19" rx="3" />
          <path className="fig-blaster-trim" d="M28 25 Q30 42 52 40" fill="none" strokeWidth="7" strokeLinecap="round" />
        </g>
        <circle cx="360" cy="340" r="21" className="fig-skin" />
      </g>

      {/* Neck and head */}
      <rect className="fig-skin" x="214" y="184" width="44" height="34" rx="13" />
      <circle cx="164" cy="140" r="13" className="fig-skin" />
      <circle cx="308" cy="140" r="13" className="fig-skin" />
      <ellipse className="fig-skin" cx="236" cy="132" rx="73" ry="79" />

      {/* Face */}
      {hasShades ? (
        <g>
          <path className="fig-line" d="M190 108 Q210 99 228 108" />
          <path className="fig-line" d="M246 108 Q266 99 286 108" />
          <rect className="fig-ink" x="181" y="116" width="53" height="34" rx="14" />
          <rect className="fig-ink" x="239" y="116" width="53" height="34" rx="14" />
          <path className="fig-line" d="M233 128 Q238 121 243 128" fill="none" />
          <path className="fig-ink" d="M181 126 L164 133" strokeWidth="5" />
          <path className="fig-ink" d="M292 126 L308 133" strokeWidth="5" />
          <path d="M192 134 L208 122" stroke="var(--plum-ink)" strokeWidth="4" strokeLinecap="round" opacity="0.45" />
          <path d="M250 134 L266 122" stroke="var(--plum-ink)" strokeWidth="4" strokeLinecap="round" opacity="0.45" />
        </g>
      ) : (
        <g>
          <path className="fig-line" d="M194 110 Q210 102 225 110" />
          <path className="fig-line" d="M247 110 Q262 102 279 110" />
          <circle className="fig-ink" cx="211" cy="128" r="6" />
          <circle className="fig-ink" cx="262" cy="128" r="6" />
          <circle className="fig-trim" cx="213" cy="126" r="1.8" />
          <circle className="fig-trim" cx="264" cy="126" r="1.8" />
        </g>
      )}
      <path className="fig-line" d="M236 128 Q225 150 240 155" fill="none" />
      {figure.hair === "sweep" ? (
        <path d="M206 170 Q238 194 268 164 Q242 207 206 170 Z" className="fig-ink" />
      ) : figure.accessory === "mike" ? (
        <g>
          <path d="M200 160 Q238 204 278 158 Q242 186 200 160 Z" className="fig-ink" />
          <path d="M212 165 Q239 182 266 163 Q239 174 212 165 Z" className="fig-trim" />
        </g>
      ) : (
        <path className="fig-line" d="M208 168 Q238 188 270 164" fill="none" strokeWidth="5" />
      )}

      {/* Hair */}
      {figure.hair === "sweep" && (
        <g>
          <path className="fig-hair-blond" d="M160 122 Q154 48 236 40 Q318 38 318 102 Q296 72 250 74 Q194 76 176 128 Z" />
          <path className="fig-hair-blond" d="M236 48 Q292 38 326 88 Q294 60 246 66 Z" />
          <path className="fig-line" d="M176 96 Q206 68 250 66" fill="none" opacity="0.35" />
        </g>
      )}
      {figure.hair === "crop" && (
        <g>
          <path className="fig-hair-grey" d="M163 114 Q166 50 238 46 Q306 48 311 110 Q288 82 236 82 Q186 82 163 114 Z" />
          <path className="fig-hair-grey" d="M165 116 Q160 138 170 150 L176 122 Z" />
          <path className="fig-hair-grey" d="M307 114 Q314 136 304 150 L298 122 Z" />
        </g>
      )}
      {figure.hair === "white" && (
        <g>
          <path className="fig-hair-white" d="M160 118 Q156 46 236 40 Q318 40 318 112 Q296 78 244 78 Q192 78 160 122 Z" />
          <path className="fig-line" d="M214 60 Q242 52 274 66" fill="none" opacity="0.35" />
        </g>
      )}
      {figure.hair === "neat" && (
        <g>
          <path className="fig-hair-dark" d="M164 114 Q166 46 236 42 Q310 44 314 108 Q290 78 238 78 Q190 80 164 114 Z" />
          <path className="fig-hair-dark" d="M186 62 Q236 42 290 68 Q238 56 194 74 Z" />
        </g>
      )}

      {/* Raised microphone arm for The Orator. */}
      {hasMike && (
        <g>
          <path d="M180 238 Q112 242 116 184" className="fig-arm" />
          <circle cx="118" cy="180" r="20" className="fig-skin" />
          <rect className="fig-ink" x="108" y="146" width="17" height="52" rx="8" transform="rotate(14 116 170)" />
          <circle cx="114" cy="144" r="22" className="fig-trim" />
          <path className="fig-line" d="M96 138 H132 M98 148 H130 M114 126 V162" fill="none" opacity="0.55" />
        </g>
      )}
    </svg>
  );
}
