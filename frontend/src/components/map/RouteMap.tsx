"use client";

import { useEffect, useRef, useState } from "react";
import "leaflet/dist/leaflet.css";
import type { Waypoint } from "@/lib/types";

import { useTx } from "@/lib/i18n";
/**
 * Real map (OpenStreetMap tiles via Leaflet, free, no API key) with the truck's stops,
 * the route line, and the truck at its last checked-in stop.
 * Needs internet for the map tiles; without it the stops and line still draw on a blank map.
 */
export default function RouteMap({ waypoints, height = 320 }: { waypoints: Waypoint[]; height?: number }) {
  const tx = useTx();
  const box = useRef<HTMLDivElement | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let map: any = null;
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !box.current || waypoints.length === 0) return;
      map = L.map(box.current, { scrollWheelZoom: false });
      const tiles = L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 18,
        attribution: "&copy; OpenStreetMap contributors",
      }).addTo(map);
      tiles.on("tileerror", () => setFailed(true));

      const pts = waypoints.map((w) => [w.lat, w.lng] as [number, number]);
      L.polyline(pts, { color: "#64748b", weight: 4, opacity: 0.6, dashArray: "6 6" }).addTo(map);
      const lastDone = waypoints.reduce((acc, w, i) => (w.completed ? i : acc), -1);
      if (lastDone > 0) L.polyline(pts.slice(0, lastDone + 1), { color: "#10b981", weight: 5 }).addTo(map);

      const colour = { PICKUP: "#0284c7", DROP: "#f59e0b", CHECKPOINT: "#64748b" } as const;
      waypoints.forEach((w, i) => {
        L.circleMarker([w.lat, w.lng], {
          radius: 7, color: "#fff", weight: 2, fillOpacity: 1,
          fillColor: w.completed ? "#10b981" : colour[w.type],
        }).addTo(map).bindTooltip(`${i + 1}. ${w.name} (${w.type.toLowerCase()}${w.completed ? ", done" : ""})`);
      });
      const here = waypoints[Math.max(0, lastDone)];
      L.marker([here.lat, here.lng], {
        icon: L.divIcon({ className: "", html: '<div style="font-size:26px;line-height:26px">🚛</div>', iconSize: [26, 26], iconAnchor: [13, 13] }),
      }).addTo(map).bindTooltip(lastDone >= 0 ? `Truck at: ${here.name}` : "Truck at origin");
      map.fitBounds(L.latLngBounds(pts), { padding: [30, 30] });
    })();
    return () => {
      cancelled = true;
      if (map) map.remove();
    };
  }, [JSON.stringify(waypoints)]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative">
      <div ref={box} style={{ height }} className="w-full rounded-b-2xl z-0" />
      {failed && (
        <span className="absolute bottom-2 left-2 z-[400] text-[10px] bg-white/90 text-slate-600 px-2 py-1 rounded">
          {tx("Map tiles need internet; stops are still shown.")}
        </span>
      )}
    </div>
  );
}
