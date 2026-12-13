"use client";

import React from "react";
import type { TableShape, TableStatusValue } from "@/lib/floor-plan";

interface TableSvgIllustrationProps {
  number: string;
  capacity: number;
  shape: TableShape;
  status?: TableStatusValue;
  rotation?: number;
  selected?: boolean;
  showStatusDot?: boolean;
  compact?: boolean;
}

const STATUS_DOT_COLOR: Record<TableStatusValue, string> = {
  AVAILABLE: "#10b981", // Green
  OCCUPIED: "#ef4444", // Red
  NEEDS_CLEANING: "#f59e0b", // Yellow
  RESERVED: "#0ea5e9", // Sky
};

function ChairSvg({
  x,
  y,
  angleDeg,
}: {
  x: number;
  y: number;
  angleDeg: number;
}) {
  return (
    <g transform={`translate(${x}, ${y}) rotate(${angleDeg})`}>
      {/* Chair seat */}
      <rect
        x={-9}
        y={-8}
        width={18}
        height={14}
        rx={3}
        className="fill-zinc-100 stroke-zinc-500 dark:fill-zinc-800 dark:stroke-zinc-400"
        strokeWidth={1.1}
      />
      {/* Chair curved backrest */}
      <path
        d="M -10 -7 Q 0 -13 10 -7 L 10 -4 Q 0 -9 -10 -4 Z"
        className="fill-zinc-300 stroke-zinc-600 dark:fill-zinc-700 dark:stroke-zinc-300"
        strokeWidth={1}
      />
    </g>
  );
}

export function TableSvgIllustration({
  number,
  capacity,
  shape,
  status = "AVAILABLE",
  rotation = 0,
  selected = false,
  showStatusDot = true,
  compact = false,
}: TableSvgIllustrationProps) {
  const cap = Math.max(1, Math.min(20, capacity));

  // Compute SVG canvas & tabletop geometry
  let svgW = 112;
  let svgH = 112;
  let tableW = 64;
  let tableH = 64;
  const chairs: Array<{ x: number; y: number; angleDeg: number }> = [];

  if (shape === "ROUND") {
    const diameter =
      cap <= 2 ? 52 : cap <= 4 ? 64 : cap <= 6 ? 76 : cap <= 8 ? 88 : 100;
    const total = compact ? 92 : diameter + 44;
    svgW = total;
    svgH = total;
    tableW = compact ? 44 : diameter;
    tableH = compact ? 44 : diameter;
    const radius = tableW / 2 + 11;
    const cx = svgW / 2;
    const cy = svgH / 2;

    for (let i = 0; i < cap; i++) {
      const rad = (i * 2 * Math.PI) / cap - Math.PI / 2;
      const x = cx + Math.cos(rad) * radius;
      const y = cy + Math.sin(rad) * radius;
      const angleDeg = (rad * 180) / Math.PI - 90;
      chairs.push({ x, y, angleDeg });
    }
  } else if (shape === "SQUARE") {
    const side = compact ? 44 : cap <= 4 ? 62 : cap <= 8 ? 76 : 88;
    const total = compact ? 92 : side + 44;
    svgW = total;
    svgH = total;
    tableW = side;
    tableH = side;
    const cx = svgW / 2;
    const cy = svgH / 2;
    const offset = side / 2 + 11;

    // Distribute around 4 sides
    const sides = [0, 1, 2, 3]; // top, right, bottom, left
    for (let i = 0; i < cap; i++) {
      const sideIdx = sides[i % 4];
      const countOnSide = Math.floor((cap - 1 - (i % 4)) / 4) + 1;
      const posIndex = Math.floor(i / 4);
      const spread =
        countOnSide === 1
          ? 0
          : ((posIndex / (countOnSide - 1)) - 0.5) * (side - 22);

      if (sideIdx === 0) chairs.push({ x: cx + spread, y: cy - offset, angleDeg: 0 });
      else if (sideIdx === 1) chairs.push({ x: cx + offset, y: cy + spread, angleDeg: 90 });
      else if (sideIdx === 2) chairs.push({ x: cx + spread, y: cy + offset, angleDeg: 180 });
      else chairs.push({ x: cx - offset, y: cy + spread, angleDeg: 270 });
    }
  } else {
    // RECTANGLE
    const longSeats = Math.max(2, Math.ceil((cap - 2) / 2));
    tableW = compact ? 64 : Math.max(96, longSeats * 32 + 14);
    tableH = compact ? 40 : 58;
    svgW = compact ? 96 : tableW + 44;
    svgH = compact ? 84 : tableH + 44;
    const cx = svgW / 2;
    const cy = svgH / 2;

    const topCount = Math.ceil(Math.max(0, cap - 2) / 2);
    const bottomCount = Math.floor(Math.max(0, cap - 2) / 2);
    const sideEnds = Math.min(2, cap - topCount - bottomCount);

    for (let i = 0; i < topCount; i++) {
      const spread =
        topCount === 1 ? 0 : (i / (topCount - 1) - 0.5) * (tableW - 24);
      chairs.push({ x: cx + spread, y: cy - tableH / 2 - 11, angleDeg: 0 });
    }
    for (let i = 0; i < bottomCount; i++) {
      const spread =
        bottomCount === 1 ? 0 : (i / (bottomCount - 1) - 0.5) * (tableW - 24);
      chairs.push({ x: cx + spread, y: cy + tableH / 2 + 11, angleDeg: 180 });
    }
    if (sideEnds >= 1) {
      chairs.push({ x: cx - tableW / 2 - 11, y: cy, angleDeg: 270 });
    }
    if (sideEnds >= 2) {
      chairs.push({ x: cx + tableW / 2 + 11, y: cy, angleDeg: 90 });
    }
  }

  const cx = svgW / 2;
  const cy = svgH / 2;
  const dotColor = STATUS_DOT_COLOR[status] ?? STATUS_DOT_COLOR.AVAILABLE;

  return (
    <svg
      width={svgW}
      height={svgH}
      viewBox={`0 0 ${svgW} ${svgH}`}
      className="overflow-visible select-none"
    >
      <g transform={`rotate(${rotation} ${cx} ${cy})`}>
        {/* Selection halo */}
        {selected && (
          <rect
            x={cx - tableW / 2 - 14}
            y={cy - tableH / 2 - 14}
            width={tableW + 28}
            height={tableH + 28}
            rx={shape === "ROUND" ? 999 : 14}
            fill="none"
            stroke="#f59e0b"
            strokeWidth={2}
            strokeDasharray="4 3"
          />
        )}

        {/* Chairs */}
        {chairs.map((c, idx) => (
          <ChairSvg key={idx} x={c.x} y={c.y} angleDeg={c.angleDeg} />
        ))}

        {/* Tabletop */}
        {shape === "ROUND" ? (
          <circle
            cx={cx}
            cy={cy}
            r={tableW / 2}
            className="fill-white stroke-zinc-700 dark:fill-zinc-900 dark:stroke-zinc-300"
            strokeWidth={1.6}
          />
        ) : (
          <rect
            x={cx - tableW / 2}
            y={cy - tableH / 2}
            width={tableW}
            height={tableH}
            rx={8}
            className="fill-white stroke-zinc-700 dark:fill-zinc-900 dark:stroke-zinc-300"
            strokeWidth={1.6}
          />
        )}

        {/* Subtle inner architectural trim */}
        {shape === "ROUND" ? (
          <circle
            cx={cx}
            cy={cy}
            r={Math.max(10, tableW / 2 - 5)}
            fill="none"
            className="stroke-zinc-300 dark:stroke-zinc-700"
            strokeWidth={0.8}
          />
        ) : (
          <rect
            x={cx - tableW / 2 + 5}
            y={cy - tableH / 2 + 5}
            width={Math.max(12, tableW - 10)}
            height={Math.max(12, tableH - 10)}
            rx={5}
            fill="none"
            className="stroke-zinc-300 dark:stroke-zinc-700"
            strokeWidth={0.8}
          />
        )}
      </g>

      {/* Upright Table Label */}
      <text
        x={cx}
        y={cy + 3.5}
        textAnchor="middle"
        className="fill-zinc-900 dark:fill-zinc-100 font-mono font-bold"
        style={{ fontSize: compact ? "10px" : "11px", pointerEvents: "none" }}
      >
        {number}
      </text>

      {/* Live Status Indicator Dot */}
      {showStatusDot && (
        <circle
          cx={cx + tableW / 2 - 4}
          cy={cy - tableH / 2 + 4}
          r={5}
          fill={dotColor}
          className="stroke-white dark:stroke-zinc-950"
          strokeWidth={1.5}
        />
      )}
    </svg>
  );
}
