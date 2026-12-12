"use client";

import { forceCollide, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";

type Bubble = SimulationNodeDatum & {
  id: string;
  name: string;
  amount: number;
  side: "yes" | "no" | null;
  r: number;
};

function layout(stakes: { userId: string; name: string; amount: number | null; side: "yes" | "no" | null }[]): Bubble[] {
  const width = 640;
  const height = 280;
  const initial: Bubble[] = stakes.map((stake, index) => ({
    id: stake.userId,
    name: stake.name,
    amount: stake.amount ?? 0,
    side: stake.side,
    r: stake.amount === null ? 18 : 16 + Math.sqrt(stake.amount) * 2.2,
    x: stake.side === "no" ? 460 : stake.side === "yes" ? 180 : 320,
    y: 40 + (index % 6) * 36,
  }));
  const sim = forceSimulation(initial)
    .force("x", forceX<Bubble>((node) => (node.side === "yes" ? width * 0.32 : node.side === "no" ? width * 0.68 : width / 2)).strength(0.14))
    .force("y", forceY(height / 2).strength(0.08))
    .force("collide", forceCollide<Bubble>((node) => node.r + 3))
    .stop();
  for (let i = 0; i < 180; i += 1) sim.tick();
  return initial.map((node) => ({ ...node }));
}

export function StakeBubbles({
  stakes,
  hiddenCount = 0,
}: {
  stakes: { userId: string; name: string; amount: number | null; side: "yes" | "no" | null }[];
  hiddenCount?: number;
}) {
  const hidden = Array.from({ length: hiddenCount }, (_, index) => ({
    userId: `hidden-${index}`,
    name: "",
    amount: null,
    side: null as "yes" | "no" | null,
  }));
  const nodes = layout([...stakes, ...hidden]);

  return (
    <svg viewBox="0 0 640 280" className="h-64 w-full" role="img" aria-label="Stakes sized by amount">
      {nodes.map((node) => (
        <g key={node.id} transform={`translate(${node.x ?? 0} ${node.y ?? 0})`}>
          <circle r={node.r} fill={node.name ? (node.side === "no" ? "#ef5b4c" : "#1f4bff") : "#8a7e72"} opacity={0.92} />
          {node.name ? (
            <text textAnchor="middle" y={4} fill="#fffaf3" fontSize={11} fontWeight={600}>
              {node.name.slice(0, 8)}
            </text>
          ) : null}
        </g>
      ))}
    </svg>
  );
}
