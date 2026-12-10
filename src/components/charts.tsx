"use client";

import { AxisBottom } from "@visx/axis";
import { Group } from "@visx/group";
import { scaleLinear, scalePoint } from "@visx/scale";
import { LinePath } from "@visx/shape";

export function OddsHistory({
  points,
}: {
  points: { at: string; yesShare: number; name: string }[];
}) {
  const width = 640;
  const height = 220;
  const margin = { top: 24, right: 20, bottom: 36, left: 44 };
  const dot = 5;
  const x = scalePoint({
    domain: points.map((point) => point.at),
    range: [margin.left, width - margin.right],
    padding: 0.2,
  });
  const y = scaleLinear({
    domain: [0, 1],
    range: [height - margin.bottom - dot, margin.top + dot],
    clamp: true,
  });
  const share = (value: number) => Math.min(1, Math.max(0, value));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Yes share over time">
      <Group>
        <LinePath
          data={points}
          x={(point) => x(point.at) ?? margin.left}
          y={(point) => y(share(point.yesShare))}
          stroke="#1f4bff"
          strokeWidth={2}
        />
        {points.map((point) => (
          <circle key={point.at} cx={x(point.at) ?? margin.left} cy={y(share(point.yesShare))} r={4} fill="#1a1714">
            <title>{point.name}</title>
          </circle>
        ))}
        <AxisBottom
          top={height - margin.bottom}
          scale={x}
          tickFormat={(value) => String(value).slice(5, 10)}
          numTicks={4}
          stroke="#e4d5c3"
          tickStroke="#e4d5c3"
        />
      </Group>
    </svg>
  );
}

export function SeasonRace({
  series,
  weeks,
}: {
  series: { id: string; name: string; points: (number | null)[] }[];
  weeks: string[];
}) {
  const width = 720;
  const height = 280;
  const margin = { top: 16, right: 16, bottom: 32, left: 44 };
  let last = 0;
  for (const row of series) {
    row.points.forEach((point, index) => {
      if (point !== null && index > last) last = index;
    });
  }
  const shown = weeks.slice(0, Math.max(last + 1, 1));
  const flat = series.flatMap((row) => row.points.slice(0, shown.length).filter((point): point is number => point !== null));
  const y = scaleLinear({
    domain: [0, Math.max(1200, ...flat)],
    range: [height - margin.bottom, margin.top],
  });
  const x = scalePoint({
    domain: shown,
    range: [margin.left, width - margin.right],
    padding: 0,
  });
  const colors = ["#1f4bff", "#ef5b4c", "#1f7a4d", "#a16207", "#1a1714", "#7c3aed"];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="Bankroll by week">
      {series.map((row, index) => {
        const data = row.points
          .slice(0, shown.length)
          .map((point, week) => ({ point, week: shown[week] }))
          .filter((item) => item.point !== null);
        return (
          <g key={row.id}>
            <LinePath
              data={data}
              x={(item) => x(item.week) ?? 0}
              y={(item) => y(item.point ?? 0)}
              stroke={colors[index % colors.length]}
              strokeWidth={2}
            />
            {data.map((item) => (
              <circle key={item.week} cx={x(item.week) ?? 0} cy={y(item.point ?? 0)} r={3.5} fill={colors[index % colors.length]} />
            ))}
          </g>
        );
      })}
      <AxisBottom top={height - margin.bottom} scale={x} tickFormat={(value) => String(value)} numTicks={shown.length} stroke="#e4d5c3" tickStroke="#e4d5c3" />
    </svg>
  );
}

export function Sparkline({ points }: { points: (number | null)[] }) {
  const data = points.filter((point): point is number => point !== null);
  if (data.length < 2) return null;
  const width = 160;
  const height = 40;
  const x = scaleLinear({ domain: [0, data.length - 1], range: [0, width] });
  const y = scaleLinear({ domain: [Math.min(...data), Math.max(...data)], range: [height - 2, 2] });
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="h-10 w-40" aria-hidden="true">
      <LinePath data={data} x={(_, index) => x(index)} y={(point) => y(point)} stroke="#1f4bff" strokeWidth={2} />
    </svg>
  );
}
