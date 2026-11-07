import { createContext, useContext, useState } from "react";
import * as Crypto from "expo-crypto";
import type { ReportDraft } from "./types";

/** Holds the report while the citizen moves through steps 1–4. */
interface Ctx {
  draft: ReportDraft;
  update: (patch: Partial<ReportDraft>) => void;
  reset: () => void;
}

const newDraft = (): ReportDraft => ({
  clientUuid: Crypto.randomUUID(),
  photos: [],
  aiConsent: false,
  createdAt: new Date().toISOString(),
});

const ReportDraftContext = createContext<Ctx | null>(null);

export function ReportDraftProvider({ children }: { children: React.ReactNode }) {
  const [draft, setDraft] = useState<ReportDraft>(newDraft);
  return (
    <ReportDraftContext.Provider
      value={{ draft, update: (p) => setDraft((d) => ({ ...d, ...p })), reset: () => setDraft(newDraft()) }}
    >
      {children}
    </ReportDraftContext.Provider>
  );
}

export function useReportDraft() {
  const ctx = useContext(ReportDraftContext);
  if (!ctx) throw new Error("useReportDraft must be used inside ReportDraftProvider");
  return ctx;
}
