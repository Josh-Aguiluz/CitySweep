import { CircleCheck, ClipboardList, Clock, Flame, Route, Timer, TrendingUp } from "lucide-react";
import { Card, SectionTitle } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { KpiCard } from "@/components/ui/KpiCard";
import { RecentReportsTable } from "@/components/dashboard/RecentReportsTable";
import { HeatmapPreview } from "@/components/dashboard/HeatmapPreview";
import { ActiveRoutesList } from "@/components/dashboard/ActiveRoutesList";
import { mockActiveRoutes, mockKpis, mockRecentReports } from "@/lib/mock-data";
import styles from "@/components/dashboard/dashboard.module.css";

/** Figma: "Dispatcher / Dashboard" (node 47:1159). Uses mock data until the API is wired. */
export default function DispatcherDashboardPage() {
  const k = mockKpis;
  return (
    <>
      <div className={styles.kpiGrid}>
        <KpiCard icon={ClipboardList} value={k.reportsThisMonth} label="Reports This Month" tone="#2e9e5b" />
        <KpiCard icon={Clock} value={k.pendingValidation} label="Pending Validation" tone="#d97706" />
        <KpiCard icon={Route} value={k.activeRoutes} label="Active Routes" tone="#6366f1" />
        <KpiCard icon={TrendingUp} value={k.resolvedThisWeek} label="Resolved This Week" tone="#2e9e5b" />
        <KpiCard icon={Timer} value={`${k.avgResolutionHours}h`} label="Avg. Resolution" tone="#0d9488" />
      </div>

      <div className={styles.stack}>
        <Card flush>
          <div className={styles.cardHead}>
            <SectionTitle title="Recent Reports" action={{ label: "View all", href: "/dispatcher/reports" }} />
          </div>
          <RecentReportsTable rows={mockRecentReports} />
        </Card>

        <Card>
          <SectionTitle title="Heatmap Preview" action={{ label: "Open", href: "/dispatcher/map" }} />
          <HeatmapPreview />
        </Card>

        <Card>
          <SectionTitle title="Active Routes" action={{ label: "All routes", href: "/dispatcher/routes" }} />
          <ActiveRoutesList routes={mockActiveRoutes} />
        </Card>
      </div>

      <div className={styles.actions}>
        <Button icon={CircleCheck} href="/dispatcher/reports?status=under_validation">Review Pending Reports</Button>
        <Button icon={Route} variant="secondary" href="/dispatcher/routes/new">Create Route</Button>
        <Button icon={Flame} variant="secondary" href="/dispatcher/map">View Heatmap</Button>
      </div>
    </>
  );
}
