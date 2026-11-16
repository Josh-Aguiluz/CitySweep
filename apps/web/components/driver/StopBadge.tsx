// SPDX-License-Identifier: HAU
import type { StopStatus } from "@/lib/types";
import ui from "@/components/ui/ui.module.css";
import { STOP_LABEL, STOP_TONE } from "./stops";

/** Kamukha ng StatusBadge pero para sa stop status (pending / arrived / collected / skipped). */
export function StopBadge({ status }: { status: StopStatus }) {
  const tone = STOP_TONE[status];
  return (
    <span className={ui.badge} style={{ color: `var(--st-${tone})`, background: `var(--st-${tone}-bg)` }}>
      <span className={ui.badgeDot} />
      {STOP_LABEL[status]}
    </span>
  );
}
