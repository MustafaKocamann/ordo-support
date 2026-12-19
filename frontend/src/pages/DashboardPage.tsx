import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { getDashboard } from "../api";
import type { DashboardData } from "../types";

const GREEN = "#06D6A0";
const MARIGOLD = "#FFC145";
const CORAL = "#F78C6B";
const CERULEAN = "#118AB2";
const RASPBERRY = "#EF476F";
const INK = "#073B4C";
const GRID = "#E3EBED";

export function formatHours(h: number | null): string {
  if (h === null) return "No data";
  if (h < 1) return `${Math.round(h * 60)} min`;
  if (h < 48) return `${h.toFixed(1)} h`;
  return `${(h / 24).toFixed(1)} days`;
}

export function weekLabel(iso: string): string {
  return new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
}

function Tile({ label, value, hint, accent }: { label: string; value: string; hint?: string; accent: string }) {
  return (
    <div className="panel tile">
      <span className="tile-dot" style={{ background: accent }} aria-hidden="true" />
      <div className="tile-label">{label}</div>
      <div className="tile-value">{value}</div>
      {hint && <div className="muted tile-hint">{hint}</div>}
    </div>
  );
}

function Chart({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <section className="panel chart" aria-label={title}>
      <h2>{title}</h2>
      {note && <p className="muted chart-note">{note}</p>}
      <div className="chart-body">{children}</div>
    </section>
  );
}

const axis = { fontSize: 12, fill: "#5b7581" };
const tooltipStyle = { borderRadius: 10, border: "none", boxShadow: "0 4px 18px rgba(7,59,76,0.18)" };

export function DashboardPage() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    getDashboard().then(setData, (e: Error) => setError(e.message));
  }, []);

  if (error) return <div className="page"><h1>Dashboard</h1><div className="panel error" role="alert">{error}</div></div>;
  if (!data) return <div className="page"><h1>Dashboard</h1><div className="panel empty">Loading</div></div>;

  const t = data.totals;
  const weekly = data.weekly.map((w) => ({ ...w, label: weekLabel(w.week) }));
  const priorities = data.by_priority;

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>Dashboard</h1>
          <p className="muted crumbs">The last {data.weekly.length} weeks, weeks start on Monday</p>
        </div>
      </div>

      <div className="tiles">
        <Tile label="Open tickets" value={String(t.open)} hint={`${t.tickets} in total`} accent={CERULEAN} />
        <Tile label="Median first reply" value={formatHours(t.median_first_reply_hours)} accent={GREEN} />
        <Tile label="Median time to solve" value={formatHours(t.median_solve_hours)} accent={MARIGOLD} />
        <Tile label="Tickets past a target" value={String(t.breached_tickets)} hint="First reply or solve" accent={RASPBERRY} />
        <Tile
          label="Satisfaction"
          value={t.satisfaction === null ? "No ratings" : `${t.satisfaction.toFixed(1)} / 5`}
          hint={`${t.ratings} ratings`}
          accent={CORAL}
        />
      </div>

      <div className="chart-grid">
        <Chart title="Ticket volume by week" note="Tickets created and tickets solved each week.">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={weekly} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} />
              <Legend />
              <Line type="monotone" dataKey="created" name="Created" stroke={CERULEAN} strokeWidth={3} dot={{ r: 3 }} />
              <Line type="monotone" dataKey="solved" name="Solved" stroke={GREEN} strokeWidth={3} dot={{ r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </Chart>

        <Chart title="Satisfaction over time" note="Average rating of tickets rated each week, out of 5.">
          <ResponsiveContainer width="100%" height={280}>
            <LineChart data={weekly} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="label" tick={axis} tickLine={false} axisLine={false} />
              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} formatter={(v) => (typeof v === "number" ? v.toFixed(2) : v)} />
              <Line type="monotone" dataKey="satisfaction" name="Average rating" stroke={CORAL} strokeWidth={3} dot={{ r: 3 }} connectNulls />
            </LineChart>
          </ResponsiveContainer>
        </Chart>

        <Chart title="Median time to first reply" note="By priority, in hours, against the target.">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={priorities} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="priority" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#EAF0F2" }} />
              <Legend />
              <Bar dataKey="median_first_reply_hours" name="Median (h)" fill={GREEN} radius={[6, 6, 0, 0]} />
              <Bar dataKey="target_first_reply_hours" name="Target (h)" fill={INK} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Chart>

        <Chart title="Median time to solve" note="By priority, in hours, against the target.">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={priorities} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="priority" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#EAF0F2" }} />
              <Legend />
              <Bar dataKey="median_solve_hours" name="Median (h)" fill={MARIGOLD} radius={[6, 6, 0, 0]} />
              <Bar dataKey="target_solve_hours" name="Target (h)" fill={INK} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Chart>

        <Chart title="SLA breaches" note="Tickets past a target, by priority.">
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={priorities} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid stroke={GRID} vertical={false} />
              <XAxis dataKey="priority" tick={axis} tickLine={false} axisLine={false} />
              <YAxis tick={axis} tickLine={false} axisLine={false} allowDecimals={false} />
              <Tooltip contentStyle={tooltipStyle} cursor={{ fill: "#EAF0F2" }} />
              <Legend />
              <Bar dataKey="breached_first_reply" name="First reply" stackId="b" fill={RASPBERRY} />
              <Bar dataKey="breached_solve" name="Solve" stackId="b" fill={CORAL} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </Chart>
      </div>
    </div>
  );
}
