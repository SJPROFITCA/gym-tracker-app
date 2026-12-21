"use client";

export interface ChartPoint {
  label: string;
  value: number;
  color?: string;
  sublabel?: string;
}

interface SimpleLineChartProps {
  points: ChartPoint[];
  unit?: string;
  lineColor?: string;
  emptyMessage?: string;
}

export function SimpleLineChart({
  points,
  unit = "kg",
  lineColor = "#10b981",
  emptyMessage = "Todavía no hay suficientes registros para graficar.",
}: SimpleLineChartProps) {
  if (points.length === 0) {
    return (
      <div className="flex h-44 items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 px-4 text-center text-xs text-zinc-500">
        {emptyMessage}
      </div>
    );
  }

  const width = 560;
  const height = 190;
  const padX = 36;
  const padTop = 20;
  const padBottom = 32;
  const innerW = width - padX * 2;
  const innerH = height - padTop - padBottom;

  const values = points.map((p) => p.value);
  const rawMin = Math.min(...values);
  const rawMax = Math.max(...values);
  const spread = rawMax - rawMin || Math.max(rawMax * 0.2, 5);
  const minVal = Math.max(0, rawMin - spread * 0.15);
  const maxVal = rawMax + spread * 0.15;

  const coords = points.map((p, i) => {
    const x =
      points.length === 1
        ? padX + innerW / 2
        : padX + (i / (points.length - 1)) * innerW;
    const y =
      padTop + innerH - ((p.value - minVal) / (maxVal - minVal || 1)) * innerH;
    return { ...p, x, y };
  });

  const polyline = coords.map((c) => `${c.x.toFixed(1)},${c.y.toFixed(1)}`).join(" ");
  const gridLevels = [0, 0.5, 1];

  return (
    <div className="w-full overflow-x-auto">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full min-w-[300px] h-48 select-none"
        role="img"
      >
        {/* Horizontal grid */}
        {gridLevels.map((t) => {
          const y = padTop + innerH * (1 - t);
          const val = minVal + (maxVal - minVal) * t;
          return (
            <g key={t}>
              <line
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="#27272a"
                strokeDasharray="3 4"
              />
              <text
                x={padX - 6}
                y={y + 4}
                textAnchor="end"
                className="fill-zinc-500 text-[10px]"
              >
                {val.toFixed(val >= 100 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {/* Line */}
        {coords.length > 1 && (
          <polyline
            fill="none"
            stroke={lineColor}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={polyline}
          />
        )}

        {/* Dots + values */}
        {coords.map((c, idx) => (
          <g key={`${c.label}-${idx}`}>
            <circle
              cx={c.x}
              cy={c.y}
              r="5"
              fill={c.color || lineColor}
              stroke="#09090b"
              strokeWidth="2"
            >
              <title>
                {c.label}: {c.value} {unit}
                {c.sublabel ? ` (${c.sublabel})` : ""}
              </title>
            </circle>
            {(coords.length <= 10 || idx === 0 || idx === coords.length - 1) && (
              <text
                x={c.x}
                y={c.y - 10}
                textAnchor="middle"
                className="fill-zinc-200 text-[10px] font-semibold"
              >
                {c.value}
                {unit ? ` ${unit}` : ""}
              </text>
            )}
            {(coords.length <= 8 ||
              idx === 0 ||
              idx === coords.length - 1 ||
              idx % Math.ceil(coords.length / 6) === 0) && (
              <text
                x={c.x}
                y={height - 10}
                textAnchor="middle"
                className="fill-zinc-500 text-[10px]"
              >
                {c.label}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
