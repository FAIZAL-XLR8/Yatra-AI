import { motion, MotionConfig } from 'motion/react'
import {
  EASE_EDITORIAL,
  VIEWPORT_ONCE,
  fadeUpVariant,
  staggerContainerVariant,
  staggerItemVariant,
} from '@/lib/motion'
import { cn } from '@/lib/utils'

/**
 * Global Motion wrapper honoring prefers-reduced-motion across the app.
 */
export function AppMotionProvider({ children }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>
}

/**
 * Smooth page transition wrapper using opacity + minimal vertical settle.
 */
export function MotionPage({ children, className }) {
  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.4, ease: EASE_EDITORIAL }}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/**
 * Subtle viewport reveal block for editorial sections and cards.
 */
export function RevealBlock({ children, className, delay = 0 }) {
  return (
    <motion.div
      variants={fadeUpVariant}
      initial="hidden"
      whileInView="visible"
      viewport={VIEWPORT_ONCE}
      custom={delay}
      className={className}
    >
      {children}
    </motion.div>
  )
}

/**
 * Staggered list container and item for destination grids & itineraries.
 */
export function StaggerGrid({ children, className }) {
  return (
    <motion.div
      variants={staggerContainerVariant}
      initial="hidden"
      whileInView="visible"
      viewport={VIEWPORT_ONCE}
      className={className}
    >
      {children}
    </motion.div>
  )
}

export function StaggerItem({ children, className }) {
  return (
    <motion.div variants={staggerItemVariant} className={className}>
      {children}
    </motion.div>
  )
}

/**
 * Tactile hover card wrapper (transform-only, zero layout shift).
 */
export function EditorialHoverCard({ children, className, onClick, onMouseEnter }) {
  return (
    <motion.div
      whileHover={{ y: -4 }}
      transition={{ duration: 0.25, ease: EASE_EDITORIAL }}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      className={cn(className)}
    >
      {children}
    </motion.div>
  )
}
