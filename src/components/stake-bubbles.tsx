"use client";

import { forceCollide, forceSimulation, forceX, forceY, type SimulationNodeDatum } from "d3-force";

type Bubble = SimulationNodeDatum & {
  id: string;
  name: string;
  amount: number;
  side: "yes" | "no";
  r: number;
};

function layout(stakes: { userId: string; name: string; amount: number; side: "yes" | "no" }[]): Bubble[] {
  const width = 640;
  const height = 280;
  const initial: Bubble[] = stakes.map((stake, index) => ({
    id: stake.userId,
    name: stake.name,
    amount: stake.amount,
    side: stake.side,
    r: 16 + Math.sqrt(stake.amount) * 2.2,
    x: stake.side === "yes" ? 180 : 460,
    y: 40 + (index % 6) * 36,
  }));
  const sim = forceSimulation(initial)
    .force("x", forceX<Bubble>((node) => (node.side === "yes" ? width * 0.32 : width * 0.68)).strength(0.14))
    .force("y", forceY(height / 2).strength(0.08))
    .force("collide", forceCollide<Bubble>((node) => node.r + 3))
    .stop();
  for (let i = 0; i < 180; i += 1) sim.tick();
  return initial.map((node) => ({ ...node }));
}

export function StakeBubbles({
  stakes,
}: {
  stakes: { userId: string; name: string; amount: number; side: "yes" | "no" }[];
}) {
  const nodes = layout(stakes);

  return (
    <svg viewBox="0 0 640 280" className="h-64 w-full" role="img" aria-label="Stakes sized by amount">
      {nodes.map((node) => (
        <g key={node.id} transform={`translate(${node.x ?? 0} ${node.y ?? 0})`}>
          <circle r={node.r} fill={node.side === "yes" ? "#1f4bff" : "#ef5b4c"} opacity={0.92} />
          <text textAnchor="middle" y={4} fill="#fffaf3" fontSize={11} fontWeight={600}>
            {node.name.slice(0, 8)}
          </text>
        </g>
      ))}
    </svg>
  );
}
