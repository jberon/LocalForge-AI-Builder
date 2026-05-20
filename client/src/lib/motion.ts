import type { Transition, Variants } from "framer-motion";

export const springs = {
  gentle: { type: "spring", stiffness: 260, damping: 28, mass: 1 } as Transition,
  snappy: { type: "spring", stiffness: 380, damping: 30, mass: 0.9 } as Transition,
  soft:   { type: "spring", stiffness: 200, damping: 26, mass: 1 } as Transition,
  pop:    { type: "spring", stiffness: 420, damping: 22, mass: 0.8 } as Transition,
} as const;

export const fadeRise: Variants = {
  hidden:  { opacity: 0, y: 6 },
  visible: { opacity: 1, y: 0, transition: springs.gentle },
  exit:    { opacity: 0, y: 4, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } },
};

export const scaleIn: Variants = {
  hidden:  { opacity: 0, scale: 0.96 },
  visible: { opacity: 1, scale: 1, transition: springs.pop },
  exit:    { opacity: 0, scale: 0.98, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } },
};

export const slideInRight: Variants = {
  hidden:  { opacity: 0, x: 8 },
  visible: { opacity: 1, x: 0, transition: springs.snappy },
  exit:    { opacity: 0, x: 4, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } },
};

export const slideInLeft: Variants = {
  hidden:  { opacity: 0, x: -8 },
  visible: { opacity: 1, x: 0, transition: springs.snappy },
  exit:    { opacity: 0, x: -4, transition: { duration: 0.18, ease: [0.4, 0, 1, 1] } },
};

export const listItem: Variants = {
  hidden:  { opacity: 0, y: 4, scale: 0.98 },
  visible: { opacity: 1, y: 0, scale: 1, transition: springs.snappy },
  exit:    { opacity: 0, y: -4, scale: 0.98, transition: { duration: 0.16, ease: [0.4, 0, 1, 1] } },
};

export const easeSpring = "cubic-bezier(0.34, 1.56, 0.64, 1)";
export const easeOutQuint = "cubic-bezier(0.22, 1, 0.36, 1)";
export const easeInQuad = "cubic-bezier(0.4, 0, 1, 1)";
