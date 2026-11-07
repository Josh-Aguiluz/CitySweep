"use client";

import { ChevronDown } from "lucide-react";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { statusLabel } from "@/components/ui/StatusBadge";
import { CATEGORY_LABEL, SEVERITY_LABEL, type AiSeverity, type ReportCategory, type ReportStatus } from "@/lib/types";
import { STATUS_CHIPS } from "./constants";
import styles from "./reports.module.css";

export interface ReportFilterValues {
  q: string;
  category: ReportCategory | "";
  severity: AiSeverity | "";
  purok: string;
  from: string; // YYYY-MM-DD
  to: string;
}

export const EMPTY_FILTERS: ReportFilterValues = { q: "", category: "", severity: "", purok: "", from: "", to: "" };

// Figma shows only these three categories (see CHECKLIST: "Other" chip decision)
const CATEGORIES: ReportCategory[] = ["uncollected", "illegal_dumping", "missed_schedule"];
const SEVERITIES: AiSeverity[] = ["high", "medium", "low", "unassessed"];

interface Props {
  draft: ReportFilterValues;
  onDraftChange: (next: ReportFilterValues) => void;
  onApply: () => void;
  puroks: string[];
  statuses: ReportStatus[];
  onToggleStatus: (s: ReportStatus) => void;
}

function Select({ label, width, value, onChange, options }: {
  label: string; width: number; value: string; onChange: (v: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <span className={styles.selectWrap}>
      <select
        aria-label={label}
        className={`${styles.field} ${styles.select}`}
        style={{ width, minWidth: width }}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        <option value="">{label}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
      <ChevronDown size={15} className={styles.selectChevron} />
    </span>
  );
}

function DateField({ label, value, min, max, onChange }: {
  label: string; value: string; min?: string; max?: string; onChange: (v: string) => void;
}) {
  return (
    <label className={styles.dateLabel}>
      {label}
      <input
        type="date"
        className={`${styles.field} ${styles.date} ${value ? styles.dateFilled : ""}`}
        value={value} min={min} max={max}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}

/** Top card on "Dispatcher / Waste Reports": search, dropdowns, date range, Apply Filters, status chips. */
export function ReportFilters({ draft, onDraftChange, onApply, puroks, statuses, onToggleStatus }: Props) {
  const set = <K extends keyof ReportFilterValues>(key: K, value: ReportFilterValues[K]) =>
    onDraftChange({ ...draft, [key]: value });

  return (
    <Card>
      <form noValidate onSubmit={(e) => { e.preventDefault(); onApply(); }}>
        <div className={styles.filterRow}>
          <label className={`${styles.field} ${styles.search}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/search.svg" alt="" width={14.4375} height={16} />
            <input
              type="search"
              placeholder="Search by ID or landmark…"
              aria-label="Search by ID or landmark"
              value={draft.q}
              onChange={(e) => set("q", e.target.value)}
            />
          </label>
          <Select
            label="Category" width={170} value={draft.category}
            onChange={(v) => set("category", v as ReportFilterValues["category"])}
            options={CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABEL[c] }))}
          />
          <Select
            label="Severity" width={100} value={draft.severity}
            onChange={(v) => set("severity", v as ReportFilterValues["severity"])}
            options={SEVERITIES.map((s) => ({ value: s, label: SEVERITY_LABEL[s] }))}
          />
          <Select
            label="Purok / Zone" width={131} value={draft.purok}
            onChange={(v) => set("purok", v)}
            options={puroks.map((p) => ({ value: p, label: p }))}
          />
        </div>

        <div className={styles.filterRow}>
          <div className={styles.dateGroup}>
            <DateField label="From" value={draft.from} max={draft.to || undefined} onChange={(v) => set("from", v)} />
            <DateField label="To" value={draft.to} min={draft.from || undefined} onChange={(v) => set("to", v)} />
          </div>
          <Button type="submit" size="sm">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/icons/filter.svg" alt="" width={16} height={16} />
            Apply Filters
          </Button>
        </div>
      </form>

      <div className={styles.chips} role="group" aria-label="Filter by status">
        {STATUS_CHIPS.map((s) => {
          const active = statuses.includes(s);
          return (
            <button
              key={s}
              type="button"
              aria-pressed={active}
              className={`${styles.chip} ${active ? styles.chipActive : ""}`}
              onClick={() => onToggleStatus(s)}
            >
              {statusLabel(s)}
            </button>
          );
        })}
      </div>
    </Card>
  );
}
