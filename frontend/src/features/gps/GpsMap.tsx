"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap, LayerGroup, Marker } from "leaflet";
import "leaflet/dist/leaflet.css";

export type AgentPin = {
  user_id: number;
  full_name: string;
  status: string;
  lat: number;
  lng: number;
  battery_pct: number | null;
  accuracy_m: number | null;
  recorded_at: string;
  popupHtml: string;
};

export type OrderPin = {
  id: number;
  lat: number;
  lng: number;
  popupHtml: string;
};

const STATUS_COLOR: Record<string, string> = {
  online: "#16a34a",
  waiting: "#d97706",
  offline: "#64748b",
  sleeping: "#7c3aed",
};

const ORDER_COLOR = "#2563eb";
const DEFAULT_CENTER: [number, number] = [41.3111, 69.2797];
const DEFAULT_ZOOM = 11;

function circleIcon(L: typeof import("leaflet"), color: string, ring = false) {
  const size = ring ? 16 : 14;
  const border = ring ? `2px solid ${color}` : "2px solid #fff";
  const bg = ring ? "#fff" : color;
  return L.divIcon({
    className: "tf-gps-pin",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    popupAnchor: [0, -size / 2],
    html: `<span style="display:block;width:${size}px;height:${size}px;border-radius:9999px;background:${bg};border:${border};box-shadow:0 1px 4px rgba(0,0,0,.35)"></span>`,
  });
}

export function GpsMap({
  agents,
  orders,
  focusId,
}: {
  agents: AgentPin[];
  orders: OrderPin[];
  focusId?: number | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const agentsLayerRef = useRef<LayerGroup | null>(null);
  const ordersLayerRef = useRef<LayerGroup | null>(null);
  const markersRef = useRef<Map<number, Marker>>(new Map());
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = (await import("leaflet")).default;
      if (cancelled || !containerRef.current || mapRef.current) return;

      const map = L.map(containerRef.current, {
        center: DEFAULT_CENTER,
        zoom: DEFAULT_ZOOM,
        zoomControl: true,
      });
      L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OSM</a>',
        maxZoom: 19,
      }).addTo(map);

      agentsLayerRef.current = L.layerGroup().addTo(map);
      ordersLayerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      requestAnimationFrame(() => map.invalidateSize());
      if (!cancelled) setReady(true);
    })();

    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      agentsLayerRef.current = null;
      ordersLayerRef.current = null;
      markersRef.current.clear();
      setReady(false);
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    (async () => {
      const map = mapRef.current;
      const layer = agentsLayerRef.current;
      if (!map || !layer) return;
      const L = (await import("leaflet")).default;
      if (cancelled) return;

      layer.clearLayers();
      markersRef.current.clear();
      const bounds: [number, number][] = [];

      for (const a of agents) {
        const lat = Number(a.lat);
        const lng = Number(a.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
        const marker = L.marker([lat, lng], {
          icon: circleIcon(L, STATUS_COLOR[a.status] ?? "#64748b"),
          title: a.full_name,
        });
        marker.bindPopup(a.popupHtml);
        marker.addTo(layer);
        markersRef.current.set(a.user_id, marker);
        bounds.push([lat, lng]);
      }

      const ordersLayer = ordersLayerRef.current;
      if (ordersLayer) {
        ordersLayer.clearLayers();
        for (const o of orders) {
          const lat = Number(o.lat);
          const lng = Number(o.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
          L.marker([lat, lng], {
            icon: circleIcon(L, ORDER_COLOR, true),
            title: String(o.id),
          })
            .bindPopup(o.popupHtml)
            .addTo(ordersLayer);
          bounds.push([lat, lng]);
        }
      }

      if (bounds.length === 1) {
        map.setView(bounds[0], 14);
      } else if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [40, 40], maxZoom: 14 });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [ready, agents, orders]);

  useEffect(() => {
    if (!ready || focusId == null) return;
    const marker = markersRef.current.get(focusId);
    const map = mapRef.current;
    if (!marker || !map) return;
    const ll = marker.getLatLng();
    map.setView(ll, Math.max(map.getZoom(), 14));
    marker.openPopup();
  }, [ready, focusId]);

  return <div ref={containerRef} className="h-full min-h-[360px] w-full rounded-2xl" aria-label="GPS map" />;
}
