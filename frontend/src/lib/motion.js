/**
 * Centralized Motion & GSAP Choreography Configuration
 * Keeps timing, easing curves, and reduced-motion guards separate from UI components.
 */

export const EASE_EDITORIAL = [0.22, 1, 0.36, 1]

export const VIEWPORT_ONCE = { once: true, amount: 0.18 }

export const fadeUpVariant = {
  hidden: { opacity: 0, y: 18 },
  visible: (delay = 0) => ({
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.55,
      delay,
      ease: EASE_EDITORIAL,
    },
  }),
}

export const fadeInVariant = {
  hidden: { opacity: 0 },
  visible: (delay = 0) => ({
    opacity: 1,
    transition: {
      duration: 0.45,
      delay,
      ease: EASE_EDITORIAL,
    },
  }),
}

export const staggerContainerVariant = {
  hidden: {},
  visible: {
    transition: {
      staggerChildren: 0.075,
      delayChildren: 0.05,
    },
  },
}

export const staggerItemVariant = {
  hidden: { opacity: 0, y: 16 },
  visible: {
    opacity: 1,
    y: 0,
    transition: {
      duration: 0.48,
      ease: EASE_EDITORIAL,
    },
  },
}

export function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
