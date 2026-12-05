import { AlertTriangle, CheckCircle2 } from "lucide-react";
import {
  VOLUME_STATUS_LABELS,
  type MuscleAudit,
  type RoutineAudit,
  type VolumeStatus,
} from "@/lib/science-engine/volumeAndRisk";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

/** Traffic light: the label is always written out, so colour is never the only signal. */
const STATUS_STYLE: Record<VolumeStatus, { bar: string; text: string }> = {
  under_mev: { bar: "bg-amber-500", text: "text-amber-400" },
  optimal_mav: { bar: "bg-emerald-500", text: "text-emerald-400" },
  high_approaching_mrv: { bar: "bg-orange-500", text: "text-orange-400" },
  over_mrv: { bar: "bg-red-500", text: "text-red-400" },
};

function MuscleBar({ row }: { row: MuscleAudit }) {
  const { landmarks: l, volume, status } = row;
  // The scale ends a little past the MRV so an overshoot is visible.
  const max = Math.max(l.mrv * 1.15, volume);
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;
  const style = STATUS_STYLE[status];

  return (
    <li className="flex flex-col gap-1">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium">{row.label}</span>
        <span className="tabular-nums text-muted-foreground">
          <span className={`font-semibold ${style.text}`}>{volume}</span> series/sem
        </span>
      </div>
      <div
        role="meter"
        aria-label={`Volumen semanal de ${row.label}`}
        aria-valuemin={0}
        aria-valuemax={l.mrv}
        aria-valuenow={Math.min(volume, l.mrv)}
        aria-valuetext={`${volume} series por semana. ${VOLUME_STATUS_LABELS[status]}`}
        className="relative h-2.5 overflow-hidden rounded-full bg-secondary"
      >
        <div className={`h-full rounded-full ${style.bar}`} style={{ width: pct(volume) }} />
        {/* Landmarks: MEV, top of MAV and MRV */}
        {[l.mev, l.mavMax, l.mrv].map((mark, i) =>
          mark > 0 ? (
            <span key={i} className="absolute top-0 h-full w-px bg-foreground/60" style={{ left: pct(mark) }} aria-hidden />
          ) : null,
        )}
      </div>
      <div className="flex items-center justify-between text-[11px] text-muted-foreground">
        <span className={style.text}>{VOLUME_STATUS_LABELS[status]}</span>
        <span className="tabular-nums">
          MEV {l.mev} · MAV {l.mavMin}-{l.mavMax} · MRV {l.mrv}
        </span>
      </div>
    </li>
  );
}

export function AuditPanel({ audit, hasExercises }: { audit: RoutineAudit; hasExercises: boolean }) {
  const alerts = [
    ...audit.jointAlerts.map((a) => ({ id: `j-${a.joint}-${a.dayA}`, text: a.message })),
    ...audit.balances.flatMap((b) => (b.alert ? [{ id: `b-${b.id}`, text: b.alert }] : [])),
  ];

  if (!hasExercises) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Auditoría científica</CardTitle>
          <CardDescription>Agrega ejercicios o elige una plantilla para ver el volumen por músculo.</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  // Only muscles that receive work, plus the ones that fall short of their MEV.
  const rows = audit.muscles.filter((m) => m.volume > 0 || m.landmarks.mev > 0);

  return (
    <Card>
      <CardHeader>
        <CardTitle>Auditoría científica</CardTitle>
        <CardDescription>
          Series semanales fraccionadas: una serie cuenta completa para el músculo principal y en parte para los
          sinergistas. Las marcas verticales son MEV, fin del MAV y MRV.
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <section aria-label="Alertas" className="flex flex-col gap-2">
          {alerts.length === 0 ? (
            <p className="flex items-center gap-2 text-sm text-emerald-400">
              <CheckCircle2 className="size-4" aria-hidden /> Sin alertas de articulaciones ni de equilibrio.
            </p>
          ) : (
            alerts.map((a) => (
              <p
                key={a.id}
                role="alert"
                className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-sm"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0 text-amber-400" aria-hidden />
                <span>{a.text}</span>
              </p>
            ))
          )}
        </section>

        <section aria-label="Equilibrio antagonista" className="grid grid-cols-2 gap-3">
          {audit.balances.map((b) => (
            <div key={b.id} className="rounded-lg border p-2.5">
              <p className="text-xs text-muted-foreground">{b.title}</p>
              <p className="text-lg font-bold tabular-nums">
                {b.ratio !== null ? `${b.ratio}:1` : "—"}
              </p>
              <p className="text-[11px] tabular-nums text-muted-foreground">
                {b.volumeA} vs {b.volumeB} series
              </p>
              <Badge variant={b.alert ? "destructive" : "secondary"} className="mt-1">
                {b.alert ? "Desbalance" : "Equilibrado"}
              </Badge>
            </div>
          ))}
        </section>

        <ul className="flex flex-col gap-3">
          {rows.map((row) => (
            <MuscleBar key={row.muscle} row={row} />
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
