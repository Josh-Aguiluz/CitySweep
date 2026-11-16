// SPDX-License-Identifier: HAU
"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, CheckCircle2, ImageOff } from "lucide-react";
import { EmptyState, ErrorState, Skeleton } from "@/components/ui/AsyncState";
import { Button } from "@/components/ui/Button";
import { Modal } from "@/components/ui/Modal";
import { SEVERITY_COLOR } from "@/components/map/geo";
import { StopBadge } from "@/components/driver/StopBadge";
import { canMoveTo, isDone, STOP_LABEL, stopName } from "@/components/driver/stops";
import { useDriverRoute } from "@/components/driver/useDriverRoute";
import styles from "@/components/driver/driver.module.css";
import { ApiError, getDriverRoute, updateDriverStop } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import { CATEGORY_LABEL, SEVERITY_LABEL, type StopStatus } from "@/lib/types";

type Action = Exclude<StopStatus, "pending">;

// Laman ng confirm modal at success message para sa bawat action.
const ACTION_TEXT: Record<Action, { button: string; title: string; body: string; confirm: string; done: string }> = {
  arrived: {
    button: "Arrived",
    title: "Confirm arrival?",
    body: "This marks that you are now at this stop. The citizen will see the report as In Progress.",
    confirm: "Yes, I arrived",
    done: "Marked as arrived.",
  },
  collected: {
    button: "Collected",
    title: "Confirm collection?",
    body: "This marks the waste at this stop as collected and resolves the report. This cannot be undone.",
    confirm: "Yes, collected",
    done: "Marked as collected. Report resolved.",
  },
  skipped: {
    button: "Skipped",
    title: "Skip this stop?",
    body: "This marks the stop as skipped without collecting. This cannot be undone.",
    confirm: "Yes, skip stop",
    done: "Stop skipped.",
  },
};

/** Stop detail: report info + Arrived / Collected / Skipped na may confirm modal. */
export default function DriverStopPage() {
  const { id } = useParams<{ id: string }>();
  // May key para mag-reset yung state (notice, photo error) kapag lumipat sa ibang stop.
  return <StopDetail key={id} id={id} />;
}

function StopDetail({ id }: { id: string }) {
  const { route, setRoute, loading, error, reload } = useDriverRoute();

  const [asking, setAsking] = useState<Action | null>(null); // aling action ang nasa confirm modal
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [routeCompleted, setRouteCompleted] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);

  const stops = route?.stops ?? [];
  const stop = stops.find((s) => s.stop_id === id);
  const nextStop = stop ? stops.find((s) => s.stop_id !== stop.stop_id && !isDone(s)) : undefined;

  async function confirmAction() {
    if (!asking || !stop || !route) return;
    const action = asking;
    setBusy(true);
    setNotice(null);
    try {
      const res = await updateDriverStop(stop.stop_id, action);
      // I-update na lang natin yung local copy. Hindi na tayo nagre-reload kasi kapag tapos na yung
      // buong route, null na ang ibinabalik ng GET /driver/route at mawawala yung stop sa screen.
      setRoute({
        ...route,
        assignment_status: res.routeCompleted ? "completed" : "in_progress",
        stops: route.stops.map((s) =>
          s.stop_id === stop.stop_id
            ? {
                ...s,
                stop_status: action,
                actual_arrival: action === "skipped" ? s.actual_arrival : (s.actual_arrival ?? new Date().toISOString()),
              }
            : s,
        ),
      });
      setRouteCompleted(res.routeCompleted);
      setNotice({ ok: true, text: ACTION_TEXT[action].done });
    } catch (err) {
      setNotice({ ok: false, text: `Could not update the stop: ${(err as Error).message}` });
      // 404 = wala na sa route natin. Kunin ulit yung totoong route.
      if (err instanceof ApiError && err.status === 404) void reload();
      // 409 = tapos na pala yung stop (collected / skipped). Madalas ito kapag nawala yung sagot ng
      // server sa unang tap (mahina yung signal) tapos inulit ng driver: na-save na pala yung una.
      // Hindi tayo gumagamit ng reload() dito kasi kapag last stop yun, null na yung GET /driver/route
      // at "not on your current route" ang lalabas kahit natapos naman talaga yung route.
      if (err instanceof ApiError && err.status === 409) {
        try {
          const fresh = await getDriverRoute();
          const real = fresh?.stops.find((s) => s.stop_id === stop.stop_id);
          if (real) {
            // Bukas pa yung route: ipakita yung totoong state ng stop galing sa server.
            setRoute(fresh);
            if (isDone(real)) setNotice({ ok: true, text: `This stop was already saved as ${STOP_LABEL[real.stop_status].toLowerCase()}.` });
          } else {
            // Wala na sa open route yung stop pero sabi ng server tapos na siya, kaya completed na yung
            // route. Nasa error message yung totoong status ("Stop already collected").
            const saved: Action = /skipped/i.test(err.message) ? "skipped" : /collected/i.test(err.message) ? "collected" : action;
            setRoute({
              ...route,
              assignment_status: "completed",
              stops: route.stops.map((s) => (s.stop_id === stop.stop_id ? { ...s, stop_status: saved } : s)),
            });
            setRouteCompleted(true);
            setNotice({ ok: true, text: `This stop was already saved as ${STOP_LABEL[saved].toLowerCase()}.` });
          }
        } catch {
          // Hindi nakuha yung route (walang net ulit): iwan yung error sa taas, pwede pang ulitin.
        }
      }
    } finally {
      setBusy(false);
      setAsking(null);
    }
  }

  return (
    <>
      <Link href="/driver/route" className={styles.backLink}>
        <ArrowLeft size={18} /> Back to route
      </Link>

      {loading && (
        <div aria-busy="true" aria-label="Loading stop" style={{ display: "grid", gap: 12 }}>
          <Skeleton height={240} />
          <Skeleton height={160} />
          <Skeleton height={56} />
        </div>
      )}

      {!loading && error && !stop && <ErrorState message={error} onRetry={reload} />}

      {!loading && !error && !stop && (
        <EmptyState>
          <span>This stop is not on your current route. It may belong to a route that is already completed.</span>
          <Button variant="secondary" href="/driver">Back to Home</Button>
        </EmptyState>
      )}

      {!loading && stop && (
        <>
          <header className={styles.cardHead}>
            <div className={styles.header}>
              <h1 className={styles.title}>{stopName(stop)}</h1>
              <p className={styles.subtitle}>Stop {stop.stop_sequence} of {stops.length}</p>
            </div>
            <StopBadge status={stop.stop_status} />
          </header>

          {/* Signed link yung photo (1 hour lang), kaya may fallback kapag nag-expire o walang photo. */}
          {stop.photo_url && !photoFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={stop.photo_url}
              alt={`Photo of the reported waste at ${stopName(stop)}`}
              className={styles.photo}
              onError={() => setPhotoFailed(true)}
            />
          ) : (
            <div className={styles.photoEmpty}>
              <ImageOff size={28} />
              {stop.photo_url ? "Photo could not be loaded" : "No photo for this report"}
            </div>
          )}

          <section className={styles.card} aria-label="Report details">
            <dl className={styles.rows}>
              <div className={styles.row}>
                <dt>Report</dt>
                <dd>{shortId(stop.report_id)}</dd>
              </div>
              <div className={styles.row}>
                <dt>Category</dt>
                <dd>{CATEGORY_LABEL[stop.category]}</dd>
              </div>
              <div className={styles.row}>
                <dt>Severity</dt>
                <dd>
                  <span className={styles.chip}>
                    <span className={styles.chipDot} style={{ background: SEVERITY_COLOR[stop.severity ?? "unassessed"] }} />
                    {SEVERITY_LABEL[stop.severity ?? "unassessed"]}
                  </span>
                </dd>
              </div>
              <div className={styles.row}>
                <dt>Landmark</dt>
                <dd>{stop.landmark?.trim() || "No landmark given"}</dd>
              </div>
              {stop.description?.trim() && (
                <div className={styles.row}>
                  <dt>Description</dt>
                  <dd>{stop.description}</dd>
                </div>
              )}
              <div className={styles.row}>
                <dt>Coordinates</dt>
                <dd>{stop.latitude.toFixed(5)}, {stop.longitude.toFixed(5)}</dd>
              </div>
              {stop.actual_arrival && (
                <div className={styles.row}>
                  <dt>Arrived at</dt>
                  <dd>{formatDateTime(stop.actual_arrival)}</dd>
                </div>
              )}
            </dl>
          </section>

          {notice && (
            <div
              className={`${styles.banner} ${notice.ok ? styles.bannerOk : styles.bannerErr}`}
              role={notice.ok ? "status" : "alert"}
            >
              {notice.text}
            </div>
          )}

          {routeCompleted ? (
            <section className={styles.empty}>
              <div className={styles.emptyIcon}><CheckCircle2 size={28} /></div>
              <h2 className={styles.emptyTitle}>Route completed</h2>
              <p className={styles.muted}>That was the last open stop. Good job!</p>
              <Button href="/driver" block>Back to Home</Button>
            </section>
          ) : (
            <section className={styles.actions} aria-label="Stop actions">
              {/* Naka-disable yung button kapag hindi valid yung transition (tingnan ang canMoveTo). */}
              <Button block disabled={busy || !canMoveTo(stop.stop_status, "arrived")} onClick={() => setAsking("arrived")}>
                {ACTION_TEXT.arrived.button}
              </Button>
              <Button block disabled={busy || !canMoveTo(stop.stop_status, "collected")} onClick={() => setAsking("collected")}>
                {ACTION_TEXT.collected.button}
              </Button>
              <Button block variant="danger" disabled={busy || !canMoveTo(stop.stop_status, "skipped")} onClick={() => setAsking("skipped")}>
                {ACTION_TEXT.skipped.button}
              </Button>
              <p className={styles.muted}>
                {stop.stop_status === "pending" && "Tap Arrived when you reach this stop. Collected unlocks after that."}
                {stop.stop_status === "arrived" && "Tap Collected once the waste is loaded, or Skipped if it cannot be collected."}
                {isDone(stop) && "This stop is already finished, so it can no longer be changed."}
              </p>
              {isDone(stop) && nextStop && (
                <Button variant="secondary" block href={`/driver/stops/${nextStop.stop_id}`}>
                  Go to next stop (Stop {nextStop.stop_sequence})
                </Button>
              )}
            </section>
          )}
        </>
      )}

      {asking && (
        <Modal title={ACTION_TEXT[asking].title} onClose={() => setAsking(null)} busy={busy}>
          <p className={styles.muted} style={{ fontSize: 14, lineHeight: "21px" }}>{ACTION_TEXT[asking].body}</p>
          {/* Sariling buttons (hindi ConfirmDialog) kasi 36px lang yung buttons doon, maliit para sa phone. */}
          <div className={styles.modalButtons}>
            <Button block variant={asking === "skipped" ? "danger" : "primary"} disabled={busy} onClick={confirmAction}>
              {busy ? "Saving…" : ACTION_TEXT[asking].confirm}
            </Button>
            <Button block variant="secondary" disabled={busy} onClick={() => setAsking(null)}>Cancel</Button>
          </div>
        </Modal>
      )}
    </>
  );
}
