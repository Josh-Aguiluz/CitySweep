"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Modal";
import { EmptyState, ErrorState, SkeletonRows } from "@/components/ui/AsyncState";
import { ApiError, createRoute, getReports } from "@/lib/api";
import { formatDate } from "@/lib/format";
import { shortId } from "@/lib/mappers";
import { CATEGORY_LABEL, SEVERITY_LABEL, type ApiReport } from "@/lib/types";
import styles from "@/components/ui/data.module.css";

const MAX_STOPS = 50;

function invalidIdsFrom(e: ApiError): string[] {
  const b = e.body;
  const ids = b && typeof b === "object" ? (b as { invalidReportIds?: unknown }).invalidReportIds : undefined;
  return Array.isArray(ids) ? ids.filter((x): x is string => typeof x === "string") : [];
}

function NewRouteForm() {
  const router = useRouter();
  const params = useSearchParams();
  const idsParam = params.get("ids");

  const [reports, setReports] = useState<ApiReport[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const preselected = useRef(false);

  const load = useCallback(async (showSpinner: boolean) => {
    if (showSpinner) setReports(null);
    setError(null);
    try {
      const list = await getReports("validated");
      setReports(list);
      const present = new Set(list.map((r) => r.report_id));
      if (!preselected.current) {
        preselected.current = true;
        const wanted = (idsParam ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
        const initial = list.filter((r) => wanted.includes(r.report_id.toLowerCase())).slice(0, MAX_STOPS).map((r) => r.report_id);
        setSelected(new Set(initial));
      } else {
        setSelected((prev) => new Set([...prev].filter((id) => present.has(id))));
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not load validated reports.");
    }
  }, [idsParam]);

  useEffect(() => { void load(true); }, [load]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MAX_STOPS) next.add(id);
      return next;
    });
  }

  async function submit() {
    if (submitting || selected.size < 1 || selected.size > MAX_STOPS) return;
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await createRoute([...selected]);
      router.push(`/dispatcher/routes/${encodeURIComponent(res.routeId)}`);
    } catch (e) {
      setConfirmOpen(false);
      if (e instanceof ApiError && e.status === 409) {
        const bad = invalidIdsFrom(e);
        const list = bad.length ? ` Problem reports: ${bad.map(shortId).join(", ")}.` : "";
        const head = /[.!]$/.test(e.message) ? e.message : `${e.message}.`;
        setFormError(`${head}${list} They were unchecked and the list below was refreshed; review your selection.`);
        await load(false);
        // Yung report na nasa draft route na ng iba, "validated" pa rin kaya nasa listahan pa rin siya
        // pagka-refresh at naka-check pa. Dati 409 ulit nang 409 hangga't hindi hinahanap isa-isa,
        // kaya tinatanggal na natin sila sa selection.
        if (bad.length) setSelected((prev) => new Set([...prev].filter((id) => !bad.includes(id))));
      } else {
        setFormError(e instanceof ApiError ? e.message : "Could not create the route. Please try again.");
      }
      setSubmitting(false);
    }
  }

  const count = selected.size;

  return (
    <div className={styles.stack}>
      <Link href="/dispatcher/routes" className={styles.link}><ArrowLeft size={15} style={{ verticalAlign: -2 }} /> Back to Routes</Link>

      <Card flush>
        <div className={styles.pad}>
          <SectionTitle title="Create Route" />
          <p className={styles.note} style={{ marginTop: 8 }}>
            Select 1 to {MAX_STOPS} validated reports that are not already on an open route. The stop order is computed by
            the server, and the route line is a straight-line estimate (no road network is loaded).
          </p>
        </div>

        {error ? <ErrorState message={error} onRetry={() => void load(true)} />
          : !reports ? <SkeletonRows rows={5} />
          : reports.length === 0 ? (
            <EmptyState>
              <span>No validated reports are available. Validate reports first.</span>
              <Button href="/dispatcher/reports?status=submitted" variant="secondary">Review pending reports</Button>
            </EmptyState>
          ) : (
            <div className={styles.pickList}>
              <div className={`${styles.pickRow} ${styles.pickHead}`}>
                <span /><span>ID</span><span>Landmark</span><span className={styles.hideSm}>Category</span><span>Severity</span><span className={styles.hideSm}>Submitted</span>
              </div>
              {reports.map((r) => {
                const checked = selected.has(r.report_id);
                const sev = r.dispatcher_verified_severity ?? r.ai_severity_level;
                return (
                  <label key={r.report_id} className={styles.pickRow}>
                    <input
                      type="checkbox" checked={checked}
                      disabled={submitting || (!checked && count >= MAX_STOPS)}
                      onChange={() => toggle(r.report_id)}
                      aria-label={`Select report ${shortId(r.report_id)}`}
                    />
                    <span className={styles.mono}>{shortId(r.report_id)}</span>
                    <span>{r.landmark || "—"}</span>
                    <span className={styles.hideSm}>{CATEGORY_LABEL[r.category] ?? r.category}</span>
                    <span>{SEVERITY_LABEL[sev]}</span>
                    <span className={styles.hideSm}>{formatDate(r.submitted_at.slice(0, 10))}</span>
                  </label>
                );
              })}
            </div>
          )}
      </Card>

      {reports && reports.length >= 200 && (
        <p className={styles.note}>Only the 200 newest validated reports are listed.</p>
      )}
      {formError && <p className={styles.err} role="alert">{formError}</p>}

      <div className={styles.toolbar}>
        <Button disabled={count < 1 || count > MAX_STOPS || submitting} onClick={() => setConfirmOpen(true)}>Create Route</Button>
        <span className={styles.muted} aria-live="polite">{count} of {MAX_STOPS} selected</span>
        {count >= MAX_STOPS && <span className={styles.warn}>Maximum reached</span>}
      </div>

      <ConfirmDialog
        open={confirmOpen}
        title="Create this route?"
        confirmLabel="Create Route"
        busy={submitting}
        onConfirm={() => void submit()}
        onCancel={() => setConfirmOpen(false)}
      >
        <p style={{ margin: 0 }}>
          A draft route with {count} stop{count === 1 ? "" : "s"} will be created. The server decides the stop order. These
          reports cannot be put on another open route afterwards.
        </p>
      </ConfirmDialog>
    </div>
  );
}

export default function NewRoutePage() {
  return (
    <Suspense fallback={<SkeletonRows rows={5} />}>
      <NewRouteForm />
    </Suspense>
  );
}
