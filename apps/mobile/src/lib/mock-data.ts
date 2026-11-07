// TEMPORARY demo data copied from the Figma screens. Replace with GET /api/reports/mine.
import type { MyReport } from "./types";

const imgDumping = require("../../assets/images/sample-illegal-dumping.png");
const imgUncollected = require("../../assets/images/sample-uncollected.png");
const imgMissed = require("../../assets/images/sample-missed.png");

export const mockUser = { firstName: "Princess", fullName: "Princess Aguiluz", email: "princess@gmail.com", phone: "+63 917 638 2094" };

export const mockMyReports: MyReport[] = [
  { id: "CS-1042", category: "illegal_dumping", landmark: "Near the barangay basketball court", status: "in_progress", submittedAt: "2026-09-22", thumbnail: imgDumping },
  { id: "CS-1038", category: "uncollected", landmark: "In front of Aling Nena sari-sari store", status: "under_validation", submittedAt: "2026-09-23", thumbnail: imgUncollected },
  { id: "CS-1043", category: "missed_schedule", landmark: "Corner near the chapel", status: "submitted", submittedAt: "2026-09-24", thumbnail: imgMissed },
  { id: "CS-1024", category: "illegal_dumping", landmark: "Beside the creek footbridge", status: "resolved", submittedAt: "2026-09-15", thumbnail: imgDumping },
  { id: "CS-1019", category: "uncollected", landmark: "Near the covered court", status: "resolved", submittedAt: "2026-09-10", thumbnail: imgUncollected },
  { id: "CS-1011", category: "missed_schedule", landmark: "Purok 5, Acacia St.", status: "resolved", submittedAt: "2026-09-05", thumbnail: imgMissed },
  { id: "CS-1003", category: "illegal_dumping", landmark: "Along the national road", status: "rejected", submittedAt: "2026-09-02", thumbnail: imgDumping },
];

export const mockNotifications = [
  { id: "n1", text: "Your report #CS-1042 is now In Progress — a collection truck is on the way.", time: "2h ago", unread: true, kind: "progress" as const },
  { id: "n2", text: "Report #CS-1038 is now Under Validation by the barangay.", time: "5h ago", unread: true, kind: "validation" as const },
  { id: "n3", text: "Great news! Your report #CS-1024 has been marked Resolved.", time: "Sep 16", unread: false, kind: "resolved" as const },
  { id: "n4", text: "Report #CS-1003 was Rejected — it falls outside the barangay's collection area.", time: "Sep 2", unread: false, kind: "rejected" as const },
];

export function formatDate(iso: string) {
  return new Date(iso + "T00:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
