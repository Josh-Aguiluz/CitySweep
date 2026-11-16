// SPDX-License-Identifier: HAU
"use client";

import { RoleGuard } from "@/components/auth/RoleGuard";
import { DriverTabBar } from "@/components/driver/DriverTabBar";
import { RegisterServiceWorker } from "@/components/driver/RegisterServiceWorker";
import styles from "@/components/driver/driver.module.css";

// Driver PWA (manuscript: responsive web app for collection drivers).
// Mobile-first: lahat nasa isang 420px column, gaya ng driver frames sa Figma (row 1, right side).
// Strict yung role gaya ng /dispatcher: driver lang ang pwede dito, kahit admin hindi makakapasok.
export default function DriverLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* Nasa labas ng RoleGuard para ma-register agad kahit hindi pa naka-login (walang API call ito). */}
      <RegisterServiceWorker />
      <RoleGuard allow={["driver"]}>
        <div className={styles.app}>
          <main className={styles.main}>{children}</main>
          <DriverTabBar />
        </div>
      </RoleGuard>
    </>
  );
}
