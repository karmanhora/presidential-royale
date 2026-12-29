/** Currency glyphs shared by the profile chip, shop, pass and match payout card. */

export function CoinIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="coin-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="10.2" fill="#c9a227" stroke="#7d5f0c" strokeWidth="1.6" />
      <circle cx="12" cy="12" r="7.1" fill="none" stroke="#f7e3a1" strokeWidth="1.3" />
      <path
        d="M12 6.6l1.5 3.3 3.6.4-2.7 2.4.8 3.6L12 14.4l-3.2 1.9.8-3.6-2.7-2.4 3.6-.4z"
        fill="#7d5f0c"
      />
    </svg>
  );
}

export function DonorIcon({ size = 18 }: { size?: number }) {
  return (
    <svg
      className="donor-icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="12" cy="12" r="10.2" fill="#2a1826" stroke="#c9a227" strokeWidth="1.8" />
      <path d="M12 5.6l5.6 6.4-5.6 6.4L6.4 12z" fill="#c9a227" />
      <path d="M12 8.4l2.9 3.6-2.9 3.6-2.9-3.6z" fill="#2a1826" />
    </svg>
  );
}

export function formatCash(amount: number): string {
  return amount.toLocaleString("en-US");
}
