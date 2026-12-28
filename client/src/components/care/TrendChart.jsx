import React, { useState } from "react";
import moment from "moment";

// A simple SVG line chart (design: no chart library).
// series: [{ name, color, points: [{ at, value }] }], oldest first.
// One y-axis from yMin to yMax. Each line has a legend entry and a label at
// its last point, so colour is never the only way to tell lines apart.
// Hover a point to see its date and value.

// Chart colours (validated palette: blue and orange pass the colour-blind check).
export const CHART = {
  blue: "#5a58e8", // theme periwinkle
  orange: "#f47230",
  gold: "#e0a21b", // sun gold, a little deeper so a thin line is easy to see
  ink: "#191919",
  muted: "#666666",
  grid: "#e7e7e7",
};

const W = 640;
const PAD = { top: 16, right: 96, bottom: 28, left: 36 };

const TrendChart = ({ series, yMin = 0, yMax, yTicks, height = 220, valueLabel = (v) => v, title }) => {
  const [hover, setHover] = useState(null);
  const all = series.flatMap((s) => s.points.map((p) => new Date(p.at).getTime()));
  if (all.length === 0) return <p className="text-muted">No data yet.</p>;

  const t0 = Math.min(...all);
  const t1 = Math.max(...all);
  const plotW = W - PAD.left - PAD.right;
  const plotH = height - PAD.top - PAD.bottom;
  const x = (at) => PAD.left + (t1 === t0 ? plotW / 2 : ((new Date(at).getTime() - t0) / (t1 - t0)) * plotW);
  const y = (v) => PAD.top + plotH - ((v - yMin) / (yMax - yMin)) * plotH;
  const ticks = yTicks ?? [yMin, Math.round((yMin + yMax) / 2), yMax];

  // Where each line's end label goes. Labels closer than 15px are pushed
  // apart, so two lines that end close together stay readable.
  const labelY = {};
  series
    .filter((s) => s.points.length)
    .map((s) => ({ name: s.name, y: y(s.points[s.points.length - 1].value) + 4 }))
    .sort((a, b) => a.y - b.y)
    .forEach((l, i, list) => {
      labelY[l.name] = i > 0 ? Math.max(l.y, labelY[list[i - 1].name] + 15) : l.y;
    });

  return (
    <figure className="mb-2">
      {/* Legend: always there for two or more lines. */}
      {series.length > 1 && (
        <div className="d-flex gap-3 mb-1" style={{ color: CHART.muted, fontSize: 13 }}>
          {series.map((s) => (
            <span key={s.name}>
              <svg width="18" height="8" aria-hidden="true">
                <line x1="0" y1="4" x2="18" y2="4" stroke={s.color} strokeWidth="2" strokeLinecap="round" />
              </svg>{" "}
              {s.name}
            </span>
          ))}
        </div>
      )}
      <svg viewBox={`0 0 ${W} ${height}`} width="100%" role="img" aria-label={title} style={{ maxWidth: W, overflow: "visible" }}>
        {/* Recessive grid and y-axis labels */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.left} x2={PAD.left + plotW} y1={y(t)} y2={y(t)} stroke={CHART.grid} strokeWidth="1" />
            <text x={PAD.left - 6} y={y(t) + 4} textAnchor="end" fontSize="11" fill={CHART.muted}>
              {valueLabel(t)}
            </text>
          </g>
        ))}
        {/* First and last date */}
        <text x={x(t0)} y={height - 8} fontSize="11" fill={CHART.muted} textAnchor={t1 === t0 ? "middle" : "start"}>
          {moment(t0).format("DD-MM-YYYY")}
        </text>
        {t1 !== t0 && (
          <text x={x(t1)} y={height - 8} fontSize="11" fill={CHART.muted} textAnchor="end">
            {moment(t1).format("DD-MM-YYYY")}
          </text>
        )}

        {series.map((s) => {
          const pts = s.points;
          const last = pts[pts.length - 1];
          return (
            <g key={s.name}>
              {pts.length > 1 && (
                <polyline
                  points={pts.map((p) => `${x(p.at)},${y(p.value)}`).join(" ")}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="2"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              )}
              {pts.map((p, i) => (
                <g key={i}>
                  {/* 8px marker with a surface ring, so overlapping points stay visible */}
                  <circle cx={x(p.at)} cy={y(p.value)} r="4" fill={s.color} stroke="#ffffff" strokeWidth="2" />
                  {/* Bigger invisible target for the mouse */}
                  <circle
                    cx={x(p.at)}
                    cy={y(p.value)}
                    r="11"
                    fill="transparent"
                    onMouseEnter={() => setHover({ s, p })}
                    onMouseLeave={() => setHover(null)}
                  >
                    <title>{`${s.name}: ${valueLabel(p.value)} on ${moment(p.at).format("DD-MM-YYYY")}`}</title>
                  </circle>
                </g>
              ))}
              {/* Direct label at the last point, in text ink */}
              {last && (
                <text x={x(last.at) + 10} y={labelY[s.name]} fontSize="12" fill={CHART.ink}>
                  {s.name} {valueLabel(last.value)}
                </text>
              )}
            </g>
          );
        })}

        {hover && (
          <g pointerEvents="none">
            <line x1={x(hover.p.at)} x2={x(hover.p.at)} y1={PAD.top} y2={PAD.top + plotH} stroke={CHART.muted} strokeDasharray="3 3" />
          </g>
        )}
      </svg>
      {hover && (
        <figcaption style={{ fontSize: 13, color: CHART.ink }}>
          <b>{hover.s.name}</b>: {valueLabel(hover.p.value)} on {moment(hover.p.at).format("DD-MM-YYYY")}
        </figcaption>
      )}
    </figure>
  );
};

// A tiny trend line for a table cell. No axes; the numbers sit beside it.
export const Sparkline = ({ points, color = CHART.blue, max = 27, width = 70, height = 22 }) => {
  if (points.length < 2) return null;
  const step = width / (points.length - 1);
  const yOf = (v) => height - 2 - (v / max) * (height - 4);
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline
        points={points.map((v, i) => `${i * step},${yOf(v)}`).join(" ")}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
};

export default TrendChart;
