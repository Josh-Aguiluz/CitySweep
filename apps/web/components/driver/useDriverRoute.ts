// SPDX-License-Identifier: HAU
"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { getDriverRoute } from "@/lib/api";
import type { ApiDriverRoute } from "@/lib/types";

/**
 * Kinukuha yung current na assigned route ng naka-login na driver (GET /driver/route).
 * `route === null` ibig sabihin walang open na route (wala pang assignment, o tapos na lahat ng stops).
 * Ginagamit ng Home, Route map at Stop detail para pare-pareho yung loading / error handling nila.
 */
export function useDriverRoute() {
  const [route, setRoute] = useState<ApiDriverRoute | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Para hindi mag-setState kapag umalis na sa page habang naglo-load pa.
  const alive = useRef(true);

  const reload = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getDriverRoute();
      if (alive.current) setRoute(data);
    } catch (err) {
      if (alive.current) setError((err as Error).message);
    } finally {
      if (alive.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    void reload();
    return () => { alive.current = false; };
  }, [reload]);

  return { route, setRoute, loading, error, reload };
}
