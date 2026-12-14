"use client";
import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, CircleMarker, Popup, ZoomControl } from "react-leaflet";
import type { TenantMapPoint } from "@/lib/tenant-map-points";

export type { TenantMapPoint };

type Props = { points: TenantMapPoint[]; onView?: (tenantId: number) => void };

const INDIA_CENTER: [number, number] = [22.9734, 78.6569];

function initials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts[1]?.[0] ?? "")).toUpperCase() || "—";
}

/** Tenants plotted on an OpenStreetMap base (open-source, no API key required). A CSS filter
 * retones the tiles toward the app's indigo palette so the map reads as a clean, modern backdrop
 * instead of the loud default basemap — same treatment as the customer map in the storefront app. */
export default function TenantMap({ points, onView }: Props) {
  const center: [number, number] = points.length
    ? [
        points.reduce((sum, p) => sum + p.latitude, 0) / points.length,
        points.reduce((sum, p) => sum + p.longitude, 0) / points.length,
      ]
    : INDIA_CENTER;
  const zoom = points.length ? 5 : 4;
  const active = points.filter((p) => p.active).length;

  return (
    <div className="tenant-map-shell">
      <MapContainer center={center} zoom={zoom} scrollWheelZoom={false} zoomControl={false} className="tenant-map-canvas">
        <ZoomControl position="bottomright" />
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          className="tenant-map-tiles"
          maxZoom={19}
        />
        {points.map((p) => (
          <CircleMarker
            key={p.tenantId}
            center={[p.latitude, p.longitude]}
            radius={8}
            className={p.active ? "map-marker-active" : "map-marker-inactive"}
            pathOptions={{
              color: "#fff",
              weight: 2.5,
              fillColor: p.active ? "var(--success)" : "var(--danger)",
              fillOpacity: 0.95,
            }}
          >
            <Popup className="tenant-popup">
              <div className="tenant-popup-body">
                <div className="tenant-popup-head">
                  <span className="tenant-popup-avatar">{initials(p.tenantName)}</span>
                  <div className="tenant-popup-headtext">
                    <strong>{p.tenantName}</strong>
                    <small>{p.location}</small>
                  </div>
                </div>
                <div className="tenant-popup-meta">
                  <span className={"status-dot " + (p.active ? "on" : "off")}>{p.active ? "Active" : "Inactive"}</span>
                  <span className="tenant-popup-plan">{p.subscriptionPackage}</span>
                </div>
                {onView && (
                  <button type="button" className="map-popup-view" onClick={() => onView(p.tenantId)}>
                    View tenant →
                  </button>
                )}
              </div>
            </Popup>
          </CircleMarker>
        ))}
      </MapContainer>
      {!!points.length && (
        <div className="tenant-map-legend">
          <span><span className="dot dot-active" /> Active ({active})</span>
          <span><span className="dot dot-inactive" /> Inactive ({points.length - active})</span>
        </div>
      )}
    </div>
  );
}
