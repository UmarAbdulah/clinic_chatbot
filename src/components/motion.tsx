"use client";

import { MotionConfig, motion, type Variants } from "motion/react";

export const stagger: Variants = { hidden: {}, show: { transition: { staggerChildren: 0.07, delayChildren: 0.05 } } };
export const rise: Variants = {
  hidden: { opacity: 0, y: 10 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.22, 1, 0.36, 1] } },
};

/** Turns off movement for people who ask their device for reduced motion. */
export function CalmMotion({ children }: { children: React.ReactNode }) {
  return <MotionConfig reducedMotion="user">{children}</MotionConfig>;
}

/** Brings its `Item` children in one after another. */
export function Stagger({ className, children }: { className?: string; children: React.ReactNode }) {
  return <motion.div variants={stagger} initial="hidden" animate="show" className={className}>{children}</motion.div>;
}

export function Item({ className, children }: { className?: string; children: React.ReactNode }) {
  return <motion.div variants={rise} className={className}>{children}</motion.div>;
}
