"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Modal";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, getReport, reviewReport } from "@/lib/api";
import { formatDateTime } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import {
  CATEGORY_LABEL, SEVERITY_LABEL, type ApiReportDetail, type ReviewPayload, type SeverityLevel,
} from "@/lib/types";
import styles from "./review.module.css";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const LEVELS: SeverityLevel[] = ["low", "medium", "high"];
/** Statuses where a review decision is still valid; the server does not check, so the UI must. */
const REVIEWABLE = ["submitted", "under_validation", "validated"];

function aiText(r: ApiReportDetail) {
  if (r.ai_severity_level === "unassessed") return "Unassessed";
  const n = r.ai_confidence_score == null ? NaN : Number(r.ai_confidence_score);
  const pct = Number.isFinite(n) ? ` (${Math.round(n * 100)}% confidence)` : "";
  return `${SEVERITY_LABEL[r.ai_severity_level]}${pct}`;
}

function ReviewControls({ report, onDone }: { report: ApiReportDetail; onDone: () => Promise<void> }) {
  const [severity, setSeverity] = useState<SeverityLevel | "">("");
  const [confirm, setConfirm] = useState<ReviewPayload["decision"] | null>(null);
  const [dupOf, setDupOf] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  async function submit(decision: ReviewPayload["decision"]) {
    setMsg(null);
    if (submitting) return;
    if (severity === "") {
      setMsg({ ok: false, text: "Select a verified severity first." });
      return;
    }
    const payload: ReviewPayload = { verifiedSeverity: severity, decision };
    if (decision === "duplicate") {
      const id = dupOf.trim();
      if (!UUID_RE.test(id)) {
        setMsg({ ok: false, text: "Enter a valid report ID (full UUID) of the original report." });
        return;
      }
      if (id.toLowerCase() === report.report_id.toLowerCase()) {
        setMsg({ ok: false, text: "A report cannot be a duplicate of itself." });
        return;
      }
      payload.duplicateOf = id;
    }
    setSubmitting(true);
    try {
      await reviewReport(report.report_id, payload);
      const done = decision === "validated" ? "validated" : decision === "rejected" ? "rejected" : "marked as duplicate";
      setMsg({ ok: true, text: `Report ${done}.` });
      await onDone();
    } catch (e) {
      setMsg({ ok: false, text: e instanceof ApiError ? e.message : "Review failed. Please try again." });
      // 409 = nagbago na yung report habang bukas itong page (hal. na-assign na sa driver). Kunin ulit
      // para hindi luma yung status badge at yung mga button.
      if (e instanceof ApiError && e.status === 409) await onDone();
    } finally {
      setSubmitting(false);
      setConfirm(null);
    }
  }

  function askDuplicate() {
    const id = dupOf.trim();
    if (!UUID_RE.test(id)) {
      setMsg({ ok: false, text: "Enter a valid report ID (full UUID) of the original report." });
      return;
    }
    if (id.toLowerCase() === report.report_id.toLowerCase()) {
      setMsg({ ok: false, text: "A report cannot be a duplicate of itself." });
      return;
    }
    setMsg(null);
    setConfirm("duplicate");
  }

  return (
    <Card>
      <SectionTitle title="Review" />
      <div className={styles.controls}>
        <label className={styles.label} htmlFor="sev">Verified severity</label>
        <p className={styles.muted} style={{ margin: 0 }}>AI severity: {aiText(report)}</p>
        <select
          id="sev" className={styles.input} value={severity} disabled={submitting}
          onChange={(e) => setSeverity(e.target.value as SeverityLevel)}
        >
          <option value="" disabled>Select severity</option>
          {LEVELS.map((l) => <option key={l} value={l}>{SEVERITY_LABEL[l]}</option>)}
        </select>
        <p className={styles.muted} style={{ margin: 0 }}>
          Choose a severity to enable the decision buttons. The server requires a verified severity with every decision.
        </p>

        <label className={styles.label} htmlFor="dup">Duplicate of (full report ID, only for Mark as Duplicate)</label>
        <input
          id="dup" className={styles.input} value={dupOf} disabled={submitting}
          placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
          onChange={(e) => setDupOf(e.target.value)}
        />

        <div className={styles.btnRow}>
          <Button disabled={submitting || severity === ""} onClick={() => submit("validated")}>Validate</Button>
          <Button variant="secondary" disabled={submitting || severity === ""} onClick={() => setConfirm("rejected")}>Reject</Button>
          <Button variant="secondary" disabled={submitting || severity === ""} onClick={() => askDuplicate()}>Mark as Duplicate</Button>
        </div>
        {submitting && <p className={styles.muted}>Saving…</p>}
        {msg && <p className={msg.ok ? styles.ok : styles.err} role={msg.ok ? "status" : "alert"}>{msg.text}</p>}
      </div>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm === "rejected" ? "Reject this report?" : "Mark as duplicate?"}
        confirmLabel={confirm === "rejected" ? "Reject" : "Mark as Duplicate"}
        danger
        busy={submitting}
        onConfirm={() => { if (confirm) void submit(confirm); }}
        onCancel={() => setConfirm(null)}
      >
        <p style={{ margin: 0 }}>
          {confirm === "rejected"
            ? `Report ${shortId(report.report_id)} will be rejected and the citizen is notified.`
            : `Report ${shortId(report.report_id)} will be marked as a duplicate of ${dupOf.trim() ? shortId(dupOf.trim()) : "the original"}.`}
        </p>
      </ConfirmDialog>
    </Card>
  );
}

/** "Dispatcher / Report Review": GET /reports/:id, PATCH /reports/:id/review. */
export default function ReportReviewPage() {
  const { id } = useParams<{ id: string }>();
  const [report, setReport] = useState<ApiReportDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setReport(null);
    setError(null);
    try {
      setReport(await getReport(id));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load this report.");
    }
  }, [id]);

  useEffect(() => { void load(true); }, [load]);

  const back = (
    <Link href="/dispatcher/reports" className={styles.back}><ArrowLeft size={15} /> Back to Waste Reports</Link>
  );

  if (error && !report) {
    return (
      <div className={styles.stack}>
        {back}
        <Card><ErrorState message={error} onRetry={() => void load(true)} /></Card>
      </div>
    );
  }
  if (!report) {
    return <div className={styles.stack}>{back}<Card flush><SkeletonRows rows={5} height={48} /></Card></div>;
  }

  return (
    <div className={styles.stack}>
      {back}
      <div className={styles.head}>
        <h2>Report {shortId(report.report_id)}</h2>
        <StatusBadge status={report.status} />
      </div>
      {error && <Card><ErrorState message={error} onRetry={() => void load(false)} /></Card>}

      <div className={styles.grid}>
        <Card>
          <SectionTitle title="Details" />
          <dl className={styles.dl}>
            <dt>Report ID</dt><dd>{report.report_id}</dd>
            <dt>Category</dt><dd>{CATEGORY_LABEL[report.category] ?? report.category}</dd>
            <dt>Landmark</dt><dd>{report.landmark || "—"}</dd>
            <dt>Description</dt><dd>{report.description || "—"}</dd>
            <dt>Submitted</dt><dd>{formatDateTime(report.submitted_at)}</dd>
            <dt>Coordinates</dt><dd>{report.latitude}, {report.longitude}</dd>
            <dt>AI severity</dt><dd>{aiText(report)}</dd>
            <dt>Verified severity</dt>
            <dd>{report.dispatcher_verified_severity ? SEVERITY_LABEL[report.dispatcher_verified_severity] : "Not reviewed"}</dd>
            {report.duplicate_of && (
              <>
                <dt>Duplicate of</dt>
                <dd>
                  <Link href={`/dispatcher/reports/${report.duplicate_of}`} className={styles.back}>
                    {shortId(report.duplicate_of)}
                  </Link>
                </dd>
              </>
            )}
          </dl>
        </Card>

        <Card>
          <SectionTitle title="Status history" />
          {report.statusHistory.length === 0 ? (
            <p className={styles.muted}>No history yet.</p>
          ) : (
            <ol className={styles.timeline}>
              {report.statusHistory.map((h) => (
                <li key={h.history_id}>
                  <span className={styles.dot} />
                  <div>
                    <StatusBadge status={h.new_status} />
                    <div className={styles.muted}>
                      {formatDateTime(h.changed_at)}{h.changed_by_name ? ` · ${h.changed_by_name}` : ""}
                    </div>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </Card>
      </div>

      <Card>
        <SectionTitle title="Photos" />
        {report.photos.length === 0 ? (
          <p className={styles.muted}>No photos attached.</p>
        ) : (
          <div className={styles.gallery}>
            {report.photos.map((p) => (
              <a key={p.photo_id} href={p.photo_url} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.photo_url} alt="Report photo" className={styles.photo} />
              </a>
            ))}
          </div>
        )}
      </Card>

      {REVIEWABLE.includes(report.status) ? (
        <ReviewControls key={report.report_id} report={report} onDone={() => load(false)} />
      ) : (
        <Card>
          <SectionTitle title="Review" />
          <p className={styles.muted} style={{ marginTop: 12 }}>
            This report is already {report.status.replace(/_/g, " ")}, so it can no longer be reviewed here. Re-reviewing it
            could corrupt dispatch state.
          </p>
        </Card>
      )}
    </div>
  );
}
