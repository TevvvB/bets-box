"use client";

import { motion } from "motion/react";

export function PoolBar({ yes, no, tall = false }: { yes: number; no: number; tall?: boolean }) {
  const total = yes + no;
  const yesPct = total === 0 ? 50 : (yes / total) * 100;
  return (
    <div
      className={`flex overflow-hidden rounded-full bg-line ${tall ? "h-5" : "h-3"}`}
      role="img"
      aria-label={`Yes ${Math.round(yesPct)} percent, No ${Math.round(100 - yesPct)} percent`}
    >
      <motion.div
        className="h-full bg-yes"
        initial={false}
        animate={{ width: `${yesPct}%` }}
        transition={{ type: "spring", stiffness: 180, damping: 22 }}
      />
      <motion.div
        className="h-full bg-no"
        initial={false}
        animate={{ width: `${100 - yesPct}%` }}
        transition={{ type: "spring", stiffness: 180, damping: 22 }}
      />
    </div>
  );
}

export function yesShare(yes: number, no: number) {
  const total = yes + no;
  if (total === 0) return 0.5;
  return yes / total;
}
