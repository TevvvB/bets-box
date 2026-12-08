"use client";

import { motion } from "motion/react";

export function SentimentBar({ yes, no, voidVotes }: { yes: number; no: number; voidVotes: number }) {
  const total = Math.max(yes + no + voidVotes, 1);
  const parts = [
    { key: "yes", value: (yes / total) * 100, className: "bg-yes", label: `Yes ${yes}` },
    { key: "no", value: (no / total) * 100, className: "bg-no", label: `No ${no}` },
    { key: "void", value: (voidVotes / total) * 100, className: "bg-ink", label: `Void ${voidVotes}` },
  ];
  return (
    <div className="flex h-4 overflow-hidden rounded-full" role="img" aria-label={parts.map((part) => part.label).join(", ")}>
      {parts.map((part) => (
        <motion.div
          key={part.key}
          className={part.className}
          initial={false}
          animate={{ width: `${part.value}%` }}
          transition={{ type: "spring", stiffness: 160, damping: 20 }}
        />
      ))}
    </div>
  );
}
