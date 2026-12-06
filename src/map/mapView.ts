import maplibregl, {
  type GeoJSONSource,
  type Map as MapLibreMap,
  type Marker,
} from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import {
  computeDaySummary,
  formatTransitLines,
  getTransitSegments,
} from "../domain/distance";
import {
  SPOT_CATEGORY_ICONS,
  TRANSPORT_META,
  type DayPlan,
  type GeoPoint,
  type Spot,
  type TransportMode,
} from "../domain/types";

export const OPENFREEMAP_STYLE_URL =
  "https://tiles.openfreemap.org/styles/liberty";

export const TRANSPORT_LINE_COLORS: Record<TransportMode, string> = {
  rental_car: "#4a6b5d",
  car: "#4a6b5d",
  bicycle: "#22857b",
  walk: "#c86d3b",
  transit: "#3d52a0",
};

const DEFAULT_CENTER: [number, number] = [139.5356, 35.308]; // Shonan / Kamakura
const LEGS_SOURCE_ID = "sanpo-tabi-legs-route";
const LEGS_SOLID_LAYER_ID = "sanpo-tabi-legs-solid";
const LEGS_DASHED_LAYER_ID = "sanpo-tabi-legs-dashed";
const HIGHLIGHT_SOURCE_ID = "sanpo-tabi-highlight-leg";
const HIGHLIGHT_LAYER_ID = "sanpo-tabi-highlight-layer";
const TRAVELED_SOURCE_ID = "sanpo-tabi-traveled-route";
const TRAVELED_LAYER_ID = "sanpo-tabi-traveled-layer";

export interface FocusLegTarget {
  from: GeoPoint;
  to: GeoPoint;
  label?: string;
}

export interface TabiMapOptions {
  container: HTMLElement;
  days: DayPlan[];
  baseTransport: TransportMode;
  selectedDayIndex: number | "all";
  showTraveledOverlay: boolean;
  interactivePick?: boolean;
  onPickLocation?: (point: GeoPoint) => void;
  onError?: (message: string) => void;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function buildSpotMarkerEl(
  spot: Spot,
  orderNum: number,
  role: "start" | "goal" | "middle"
): HTMLButtonElement {
  const el = document.createElement("button");
  el.type = "button";
  el.className = `tabi-map-pin tabi-map-pin--${role} ${spot.visited ? "is-visited" : ""}`;
  const badgeText =
    role === "start" ? "S" : role === "goal" ? "G" : String(orderNum);
  el.setAttribute(
    "aria-label",
    `Day ${spot.dayIndex} ${badgeText}: ${spot.name}`
  );

  const badge = document.createElement("span");
  badge.className = "tabi-map-pin__badge";
  badge.textContent = badgeText;
  el.appendChild(badge);

  const icon = document.createElement("span");
  icon.className = "tabi-map-pin__icon";
  icon.textContent = SPOT_CATEGORY_ICONS[spot.category] ?? "📍";
  el.appendChild(icon);

  return el;
}

function buildLegMidpointEl(
  transport: TransportMode,
  label: string
): HTMLDivElement {
  const el = document.createElement("div");
  el.className = `tabi-leg-pill tabi-leg-pill--${transport}`;
  el.style.borderColor = TRANSPORT_LINE_COLORS[transport];
  el.textContent = label;
  return el;
}

export class TabiMapController {
  private map: MapLibreMap | null = null;
  private markers: Marker[] = [];
  private legMarkers: Marker[] = [];
  private draftMarker: Marker | null = null;
  private styleLoaded = false;
  private currentDays: DayPlan[] = [];
  private baseTransport: TransportMode = "rental_car";
  private selectedDayIndex: number | "all" = "all";
  private showTraveledOverlay = true;
  private highlightedLeg: FocusLegTarget | null = null;

  constructor(options: TabiMapOptions) {
    this.currentDays = options.days;
    this.baseTransport = options.baseTransport;
    this.selectedDayIndex = options.selectedDayIndex;
    this.showTraveledOverlay = options.showTraveledOverlay;

    const firstSpot = this.getVisibleDays().flatMap((d) => d.spots)[0];
    const center: [number, number] = firstSpot
      ? [firstSpot.location.lng, firstSpot.location.lat]
      : DEFAULT_CENTER;

    try {
      const map = new maplibregl.Map({
        container: options.container,
        style: OPENFREEMAP_STYLE_URL,
        center,
        zoom: 12,
        attributionControl: { compact: true },
      });

      map.addControl(
        new maplibregl.NavigationControl({ showCompass: false }),
        "top-right"
      );

      map.on("load", () => {
        this.styleLoaded = true;
        this.ensureLayers();
        this.updateRouteLines();
        this.updateHighlightLine();
        this.fitToVisibleSpots();
      });

      if (options.interactivePick !== false && options.onPickLocation) {
        map.on("click", (evt) => {
          const pt: GeoPoint = {
            lat: Number(evt.lngLat.lat.toFixed(5)),
            lng: Number(evt.lngLat.lng.toFixed(5)),
          };
          this.setDraftPin(pt);
          options.onPickLocation?.(pt);
        });
      }

      map.on("error", () => {
        options.onError?.(
          "地図タイルの読み込みに失敗しました（オフラインまたは接続不安定の可能性があります）。タイムラインと距離計算は引き続き利用できます。"
        );
      });

      this.map = map;
      this.renderMarkers();
    } catch {
      options.onError?.(
        "この環境では WebGL 地図を初期化できませんでした。タイムライン・比較・旅カード出力はそのまま利用できます。"
      );
    }
  }

  private getVisibleDays(): DayPlan[] {
    if (this.selectedDayIndex === "all") return this.currentDays;
    return this.currentDays.filter((d) => d.dayIndex === this.selectedDayIndex);
  }

  private ensureLayers(): void {
    if (!this.map || !this.styleLoaded) return;

    // Traveled route (amber glow underneath)
    if (!this.map.getSource(TRAVELED_SOURCE_ID)) {
      this.map.addSource(TRAVELED_SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: TRAVELED_LAYER_ID,
        type: "line",
        source: TRAVELED_SOURCE_ID,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#d6a449",
          "line-width": 8,
          "line-opacity": 0.45,
        },
      });
    }

    // Per-leg colored route source
    if (!this.map.getSource(LEGS_SOURCE_ID)) {
      this.map.addSource(LEGS_SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });

      // Solid lines for car / rental_car / bicycle
      this.map.addLayer({
        id: LEGS_SOLID_LAYER_ID,
        type: "line",
        source: LEGS_SOURCE_ID,
        filter: ["==", ["get", "dashed"], false],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 4.2,
          "line-opacity": 0.92,
        },
      });

      // Dashed lines for walk / transit
      this.map.addLayer({
        id: LEGS_DASHED_LAYER_ID,
        type: "line",
        source: LEGS_SOURCE_ID,
        filter: ["==", ["get", "dashed"], true],
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": 4.2,
          "line-dasharray": [2.2, 1.8],
          "line-opacity": 0.92,
        },
      });
    }

    // Highlighted single leg (when user clicks "この区間を見る")
    if (!this.map.getSource(HIGHLIGHT_SOURCE_ID)) {
      this.map.addSource(HIGHLIGHT_SOURCE_ID, {
        type: "geojson",
        data: { type: "FeatureCollection", features: [] },
      });
      this.map.addLayer({
        id: HIGHLIGHT_LAYER_ID,
        type: "line",
        source: HIGHLIGHT_SOURCE_ID,
        layout: { "line-join": "round", "line-cap": "round" },
        paint: {
          "line-color": "#e05a2b",
          "line-width": 7,
          "line-opacity": 0.95,
        },
      });
    }
  }

  private updateRouteLines(): void {
    if (!this.map || !this.styleLoaded) return;
    const days = this.getVisibleDays();

    const legFeatures: Array<{
      type: "Feature";
      properties: { color: string; dashed: boolean; transport: TransportMode };
      geometry: { type: "LineString"; coordinates: [number, number][] };
    }> = [];

    for (const day of days) {
      const summary = computeDaySummary(day, this.baseTransport);
      for (const leg of summary.legs) {
        const dashed = leg.transport === "walk" || leg.transport === "transit";
        legFeatures.push({
          type: "Feature",
          properties: {
            color: TRANSPORT_LINE_COLORS[leg.transport],
            dashed,
            transport: leg.transport,
          },
          geometry: {
            type: "LineString",
            coordinates: [
              [leg.from.location.lng, leg.from.location.lat],
              [leg.to.location.lng, leg.to.location.lat],
            ],
          },
        });
      }
    }

    const legSource = this.map.getSource(LEGS_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    legSource?.setData({
      type: "FeatureCollection",
      features: legFeatures,
    });

    const traveledFeatures = this.showTraveledOverlay
      ? days
          .map((d) => d.spots.filter((s) => s.visited))
          .filter((visited) => visited.length >= 2)
          .map((visited) => ({
            type: "Feature" as const,
            properties: {},
            geometry: {
              type: "LineString" as const,
              coordinates: visited.map((s) => [s.location.lng, s.location.lat]),
            },
          }))
      : [];

    const traveledSource = this.map.getSource(TRAVELED_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    traveledSource?.setData({
      type: "FeatureCollection",
      features: traveledFeatures,
    });
  }

  private updateHighlightLine(): void {
    if (!this.map || !this.styleLoaded) return;
    const src = this.map.getSource(HIGHLIGHT_SOURCE_ID) as
      | GeoJSONSource
      | undefined;
    if (!src) return;

    if (!this.highlightedLeg) {
      src.setData({ type: "FeatureCollection", features: [] });
      return;
    }

    src.setData({
      type: "FeatureCollection",
      features: [
        {
          type: "Feature",
          properties: {},
          geometry: {
            type: "LineString",
            coordinates: [
              [this.highlightedLeg.from.lng, this.highlightedLeg.from.lat],
              [this.highlightedLeg.to.lng, this.highlightedLeg.to.lat],
            ],
          },
        },
      ],
    });
  }

  private renderMarkers(): void {
    if (!this.map) return;
    for (const m of this.markers) m.remove();
    this.markers = [];
    for (const m of this.legMarkers) m.remove();
    this.legMarkers = [];

    const days = this.getVisibleDays();
    const showLegLabels = this.selectedDayIndex !== "all" || days.length === 1;

    for (const day of days) {
      const summary = computeDaySummary(day, this.baseTransport);

      if (showLegLabels) {
        for (const leg of summary.legs) {
          const midLng = (leg.from.location.lng + leg.to.location.lng) / 2;
          const midLat = (leg.from.location.lat + leg.to.location.lat) / 2;
          const transitSegs =
            leg.transport === "transit"
              ? getTransitSegments(leg.transitDetail)
              : [];
          const transitShort =
            transitSegs.length === 1 && transitSegs[0].serviceName.trim()
              ? ` ${transitSegs[0].serviceName.trim()}`
              : transitSegs.length > 1
                ? ` 乗換${transitSegs.length - 1}回`
                : "";
          const pillText = `${TRANSPORT_META[leg.transport].icon}${transitShort} ${leg.arterialKm.toFixed(1)}km`;
          const pillEl = buildLegMidpointEl(leg.transport, pillText);
          const transitLines =
            leg.transport === "transit"
              ? formatTransitLines(leg.transitDetail)
              : [];
          const transitHtml =
            transitLines.length > 0
              ? `<div class="tabi-map-popup__transit">${transitLines
                  .map(
                    (line, idx) =>
                      `<div>${transitLines.length > 1 ? `${idx + 1}. ` : ""}${escapeHtml(line)}</div>`
                  )
                  .join("")}</div>`
              : "";
          const popupHtml = `
            <div class="tabi-map-popup">
              <strong>${escapeHtml(leg.from.name)} → ${escapeHtml(leg.to.name)}</strong>
              <div>${TRANSPORT_META[leg.transport].icon} ${TRANSPORT_META[leg.transport].label} · 約 ${leg.arterialKm.toFixed(1)}km</div>
              ${transitHtml}
            </div>
          `;
          const lm = new maplibregl.Marker({ element: pillEl })
            .setLngLat([midLng, midLat])
            .setPopup(new maplibregl.Popup({ offset: 12 }).setHTML(popupHtml))
            .addTo(this.map!);
          this.legMarkers.push(lm);
        }
      }

      day.spots.forEach((spot, idx) => {
        const role: "start" | "goal" | "middle" =
          idx === 0
            ? "start"
            : idx === day.spots.length - 1
              ? "goal"
              : "middle";
        const el = buildSpotMarkerEl(spot, idx + 1, role);
        const popupHtml = `
          <div class="tabi-map-popup">
            <strong>Day ${day.dayIndex} · ${escapeHtml(spot.name)}</strong>
            <div>滞在目安: ${spot.stayMinutes}分 / ${spot.visited ? "通過済み" : "未通過"}</div>
            ${spot.memo ? `<p>${escapeHtml(spot.memo)}</p>` : ""}
          </div>
        `;
        const popup = new maplibregl.Popup({ offset: 18 }).setHTML(popupHtml);
        const marker = new maplibregl.Marker({ element: el })
          .setLngLat([spot.location.lng, spot.location.lat])
          .setPopup(popup)
          .addTo(this.map!);
        this.markers.push(marker);
      });
    }
  }

  public setDraftPin(point: GeoPoint | null): void {
    if (!this.map) return;
    if (!point) {
      this.draftMarker?.remove();
      this.draftMarker = null;
      return;
    }
    if (!this.draftMarker) {
      const el = document.createElement("div");
      el.className = "tabi-draft-pin";
      el.textContent = "＋";
      this.draftMarker = new maplibregl.Marker({ element: el })
        .setLngLat([point.lng, point.lat])
        .addTo(this.map);
    } else {
      this.draftMarker.setLngLat([point.lng, point.lat]);
    }
  }

  public focusSpot(spot: Spot): void {
    this.highlightedLeg = null;
    this.updateHighlightLine();
    this.map?.flyTo({
      center: [spot.location.lng, spot.location.lat],
      zoom: 14.5,
      duration: 450,
    });
  }

  public focusLeg(leg: FocusLegTarget): void {
    this.highlightedLeg = leg;
    this.updateHighlightLine();
    if (!this.map) return;
    const bounds = new maplibregl.LngLatBounds();
    bounds.extend([leg.from.lng, leg.from.lat]);
    bounds.extend([leg.to.lng, leg.to.lat]);
    this.map.fitBounds(bounds, { padding: 72, maxZoom: 14.5, duration: 450 });
  }

  public clearHighlight(): void {
    this.highlightedLeg = null;
    this.updateHighlightLine();
  }

  public fitToVisibleSpots(): void {
    if (!this.map) return;
    const spots = this.getVisibleDays().flatMap((d) => d.spots);
    if (spots.length === 0) return;
    if (spots.length === 1) {
      this.map.flyTo({
        center: [spots[0].location.lng, spots[0].location.lat],
        zoom: 13,
        duration: 450,
      });
      return;
    }
    const bounds = new maplibregl.LngLatBounds();
    for (const s of spots) {
      bounds.extend([s.location.lng, s.location.lat]);
    }
    this.map.fitBounds(bounds, { padding: 52, maxZoom: 14, duration: 450 });
  }

  public update(
    days: DayPlan[],
    baseTransport: TransportMode,
    selectedDayIndex: number | "all",
    showTraveledOverlay: boolean,
    refit = false
  ): void {
    this.currentDays = days;
    this.baseTransport = baseTransport;
    this.selectedDayIndex = selectedDayIndex;
    this.showTraveledOverlay = showTraveledOverlay;
    this.renderMarkers();
    this.updateRouteLines();
    if (refit) {
      this.fitToVisibleSpots();
    }
  }

  public destroy(): void {
    for (const m of this.markers) m.remove();
    this.markers = [];
    for (const m of this.legMarkers) m.remove();
    this.legMarkers = [];
    this.draftMarker?.remove();
    this.draftMarker = null;
    this.map?.remove();
    this.map = null;
  }
}
