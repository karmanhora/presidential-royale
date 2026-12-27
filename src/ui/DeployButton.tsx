// Adapted from beUI Base Button (https://beui.dev/components/motion/button/base)
// License: MIT. Source fetched through the beUI MCP get_component("button-base") and get_component_docs("button-base").
// Restyled completely to this project's tokens. Removed: ripple, sound, ButtonLink, variant/size maps, hover scale.
import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";

/** Press spring from beUI's lib/ease.ts (MIT). */
const SPRING_PRESS = {
  type: "spring",
  stiffness: 500,
  damping: 30,
  mass: 0.6,
} as const;

interface DeployButtonProps {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  busy?: boolean;
}

export function DeployButton({ children, onClick, disabled = false, busy = false }: DeployButtonProps) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type="button"
      className="deploy-button"
      onClick={onClick}
      disabled={disabled}
      aria-busy={busy || undefined}
      whileTap={reduce || disabled ? undefined : { scale: 0.972 }}
      transition={SPRING_PRESS}
    >
      <span className="deploy-button-label">{children}</span>
      <span className="deploy-enter" aria-hidden="true">
        ENTER
      </span>
    </motion.button>
  );
}
