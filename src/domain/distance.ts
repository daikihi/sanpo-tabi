import {
  TRANSPORT_META,
  type DayPlan,
  type GeoPoint,
  type Spot,
  type TransitLegDetail,
  type TransitSegment,
  type TransportMode,
} from "./types";

const EARTH_RADIUS_KM = 6371;

/**
 * Fallback road factor for arterial (major road) rough distance estimation.
 * Speed, traffic conditions, and speed limits are intentionally NOT modeled.
 */
export const ARTERIAL_ROAD_FACTOR = 1.28;

export function legKey(fromSpotId: string, toSpotId: string): string {
  return `${fromSpotId}->${toSpotId}`;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);

  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);

  const h =
    sinDLat * sinDLat +
    Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  const c = 2 * Math.atan2(Math.sqrt(h), Math.sqrt(Math.max(0, 1 - h)));
  return EARTH_RADIUS_KM * c;
}

export function estimateArterialDistanceKm(
  a: GeoPoint,
  b: GeoPoint,
  mode: TransportMode = "rental_car"
): number {
  const straight = haversineKm(a, b);
  const factor = TRANSPORT_META[mode]?.roadFactor ?? ARTERIAL_ROAD_FACTOR;
  return Number((straight * factor).toFixed(2));
}

export interface LegSummary {
  key: string;
  from: Spot;
  to: Spot;
  straightKm: number;
  arterialKm: number;
  transport: TransportMode;
  isOverridden: boolean;
  transitDetail?: TransitLegDetail;
}

export function getTransitSegments(detail?: TransitLegDetail): TransitSegment[] {
  if (!detail) return [];
  if (Array.isArray(detail.segments) && detail.segments.length > 0) {
    return detail.segments;
  }
  const hasLegacy = Boolean(
    detail.serviceName?.trim() ||
      detail.fromStation?.trim() ||
      detail.toStation?.trim() ||
      detail.departureTime?.trim() ||
      detail.arrivalTime?.trim() ||
      detail.memo?.trim()
  );
  if (!hasLegacy) return [];
  return [
    {
      id: "seg-1",
      serviceName: detail.serviceName ?? "",
      fromStation: detail.fromStation ?? "",
      toStation: detail.toStation ?? "",
      departureTime: detail.departureTime ?? "",
      arrivalTime: detail.arrivalTime ?? "",
      memo: detail.memo ?? "",
    },
  ];
}

export function formatSingleTransitSegment(seg: TransitSegment): string {
  const service = seg.serviceName.trim();
  const from = seg.fromStation.trim();
  const to = seg.toStation.trim();
  const dep = seg.departureTime?.trim();
  const arr = seg.arrivalTime?.trim();

  const routePart =
    from && to ? `${from} → ${to}` : from ? `${from}発` : to ? `${to}着` : "";
  const timePart =
    dep && arr ? `${dep}→${arr}` : dep ? `${dep}発` : arr ? `${arr}着` : "";

  const parts: string[] = [];
  if (service) parts.push(service);
  if (routePart && timePart) {
    parts.push(`（${routePart} · ${timePart}）`);
  } else if (routePart) {
    parts.push(`（${routePart}）`);
  } else if (timePart) {
    parts.push(`（${timePart}）`);
  }
  return parts.join(" ");
}

export function formatTransitLines(detail?: TransitLegDetail): string[] {
  return getTransitSegments(detail)
    .map(formatSingleTransitSegment)
    .filter((s) => s.length > 0);
}

export function formatTransitSummary(detail?: TransitLegDetail): string {
  const lines = formatTransitLines(detail);
  if (lines.length === 0) return "";
  if (lines.length === 1) return lines[0];
  return lines.join(" 🔁 ");
}

export function formatTransitCompact(detail?: TransitLegDetail): string {
  const segs = getTransitSegments(detail).filter(
    (s) =>
      s.serviceName.trim() ||
      s.fromStation.trim() ||
      s.toStation.trim()
  );
  if (segs.length === 0) return "";
  if (segs.length === 1) return formatSingleTransitSegment(segs[0]);
  const names = segs
    .map((s) => s.serviceName.trim() || `${s.fromStation}→${s.toStation}`)
    .filter(Boolean);
  const firstFrom = segs[0].fromStation.trim();
  const lastTo = segs[segs.length - 1].toStation.trim();
  const span = firstFrom && lastTo ? `（${firstFrom}→${lastTo}）` : "";
  return `${names.join(" → ")}${span} [乗換${segs.length - 1}回]`;
}

export type MarginStatus = "relaxed" | "balanced" | "packed";

export interface DaySummary {
  dayIndex: number;
  legs: LegSummary[];
  totalStraightKm: number;
  totalArterialKm: number;
  byTransportKm: Partial<Record<TransportMode, number>>;
  totalStayMinutes: number;
  hasCarLeg: boolean;
  marginStatus: MarginStatus;
  remainingMinutes: number;
  marginHint: string;
}

export function resolveLegTransport(
  day: DayPlan,
  fromId: string,
  toId: string,
  baseTransport: TransportMode
): { transport: TransportMode; isOverridden: boolean } {
  const key = legKey(fromId, toId);
  const override = day.legTransportOverrides[key];
  if (override) {
    return { transport: override, isOverridden: true };
  }
  return { transport: baseTransport, isOverridden: false };
}

export function computeDaySummary(
  day: DayPlan,
  baseTransport: TransportMode
): DaySummary {
  const legs: LegSummary[] = [];
  let totalStraightKm = 0;
  let totalArterialKm = 0;
  const byTransportKm: Partial<Record<TransportMode, number>> = {};

  for (let i = 0; i < day.spots.length - 1; i++) {
    const from = day.spots[i];
    const to = day.spots[i + 1];
    const { transport, isOverridden } = resolveLegTransport(
      day,
      from.id,
      to.id,
      baseTransport
    );
    const straightKm = Number(haversineKm(from.location, to.location).toFixed(2));
    const arterialKm = estimateArterialDistanceKm(
      from.location,
      to.location,
      transport
    );
    totalStraightKm += straightKm;
    totalArterialKm += arterialKm;
    byTransportKm[transport] = Number(
      ((byTransportKm[transport] ?? 0) + arterialKm).toFixed(2)
    );
    const key = legKey(from.id, to.id);
    legs.push({
      key,
      from,
      to,
      straightKm,
      arterialKm,
      transport,
      isOverridden,
      transitDetail: day.legTransitDetails?.[key],
    });
  }

  const totalStayMinutes = day.spots.reduce(
    (sum, s) => sum + Math.max(0, s.stayMinutes),
    0
  );
  const hasCarLeg =
    legs.some((l) => TRANSPORT_META[l.transport].isCarBased) ||
    TRANSPORT_META[baseTransport].isCarBased;

  const budget = day.targetBudgetMinutes > 0 ? day.targetBudgetMinutes : 480;
  const remainingMinutes = budget - totalStayMinutes;

  let marginStatus: MarginStatus;
  let marginHint: string;
  if (remainingMinutes >= 120) {
    marginStatus = "relaxed";
    marginHint =
      "滞在時間にまだ余裕があるよ。気ままな珈琲タイムや道草を1箇所挟めるペース（距離は速度非考慮の目安）。";
  } else if (remainingMinutes >= 30) {
    marginStatus = "balanced";
    marginHint =
      "ほどよい余白があるよ。移動の合間に小さな寄り道ができるくらいのバランスです。";
  } else {
    marginStatus = "packed";
    marginHint =
      "滞在予定がぎゅっと詰まり気味。どれか1箇所をゆるめたり、次回の楽しみに残しても◎";
  }

  return {
    dayIndex: day.dayIndex,
    legs,
    totalStraightKm: Number(totalStraightKm.toFixed(2)),
    totalArterialKm: Number(totalArterialKm.toFixed(2)),
    byTransportKm,
    totalStayMinutes,
    hasCarLeg,
    marginStatus,
    remainingMinutes,
    marginHint,
  };
}

/**
 * Step C: Generate rough arterial-road-based shortest draft order
 * while strictly keeping Start (first) and Goal (last) fixed.
 */
export function generateArterialDraftOrder(day: DayPlan): DayPlan {
  if (day.spots.length <= 3) {
    return {
      ...day,
      orderMode: "auto_arterial",
    };
  }

  const start = day.spots[0];
  const goal = day.spots[day.spots.length - 1];
  const middle = [...day.spots.slice(1, -1)];

  // Nearest-neighbor greedy tour from Start
  const ordered: Spot[] = [];
  const remaining = [...middle];
  let current = start;
  while (remaining.length > 0) {
    let bestIdx = 0;
    let bestScore = Infinity;
    for (let i = 0; i < remaining.length; i++) {
      const candidate = remaining[i];
      const d = haversineKm(current.location, candidate.location) * ARTERIAL_ROAD_FACTOR;
      if (d < bestScore) {
        bestScore = d;
        bestIdx = i;
      }
    }
    const [next] = remaining.splice(bestIdx, 1);
    ordered.push(next);
    current = next;
  }

  // 2-opt refinement with Start and Goal pinned
  const fullPath = [start, ...ordered, goal];
  const pathLength = (pts: Spot[]) => {
    let total = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      total += haversineKm(pts[i].location, pts[i + 1].location) * ARTERIAL_ROAD_FACTOR;
    }
    return total;
  };

  let improved = true;
  let guard = 0;
  while (improved && guard < 40) {
    improved = false;
    guard++;
    const currentLen = pathLength(fullPath);
    for (let i = 1; i < fullPath.length - 2; i++) {
      for (let j = i + 1; j < fullPath.length - 1; j++) {
        const reversed = [
          ...fullPath.slice(0, i),
          ...fullPath.slice(i, j + 1).reverse(),
          ...fullPath.slice(j + 1),
        ];
        if (pathLength(reversed) + 0.001 < currentLen) {
          fullPath.splice(0, fullPath.length, ...reversed);
          improved = true;
          break;
        }
      }
      if (improved) break;
    }
  }

  return {
    ...day,
    orderMode: "auto_arterial",
    spots: fullPath,
  };
}

/**
 * Step A: Manual reorder of middle spots (Start and Goal remain fixed unless explicitly swapped).
 * Immediately marks orderMode = "manual" so user input stays primary.
 */
export function reorderMiddleSpot(
  day: DayPlan,
  fromIndex: number,
  toIndex: number
): DayPlan {
  const n = day.spots.length;
  if (
    n <= 3 ||
    fromIndex <= 0 ||
    fromIndex >= n - 1 ||
    toIndex <= 0 ||
    toIndex >= n - 1 ||
    fromIndex === toIndex
  ) {
    return day;
  }
  const nextSpots = [...day.spots];
  const [moved] = nextSpots.splice(fromIndex, 1);
  nextSpots.splice(toIndex, 0, moved);
  return {
    ...day,
    orderMode: "manual",
    spots: nextSpots,
  };
}

/**
 * Explicitly replace Start or Goal with another spot on the route.
 */
export function swapRouteEndpoint(
  day: DayPlan,
  endpoint: "start" | "goal",
  targetSpotId: string
): DayPlan {
  const targetIdx = day.spots.findIndex((s) => s.id === targetSpotId);
  if (targetIdx === -1 || day.spots.length < 2) return day;

  const nextSpots = [...day.spots];
  if (endpoint === "start") {
    if (targetIdx === 0) return day;
    [nextSpots[0], nextSpots[targetIdx]] = [nextSpots[targetIdx], nextSpots[0]];
  } else {
    const lastIdx = nextSpots.length - 1;
    if (targetIdx === lastIdx) return day;
    [nextSpots[lastIdx], nextSpots[targetIdx]] = [
      nextSpots[targetIdx],
      nextSpots[lastIdx],
    ];
  }

  return {
    ...day,
    orderMode: "manual",
    spots: nextSpots,
  };
}

/**
 * Returns the subset of spots visible when Privacy Display Start/Goal overrides are active.
 */
export function getPrivacyDisplaySpots(day: DayPlan): Spot[] {
  if (day.spots.length === 0) return [];
  const startIdx = day.displayStartSpotId
    ? day.spots.findIndex((s) => s.id === day.displayStartSpotId)
    : 0;
  const goalIdx = day.displayGoalSpotId
    ? day.spots.findIndex((s) => s.id === day.displayGoalSpotId)
    : day.spots.length - 1;

  const safeStart = startIdx >= 0 ? startIdx : 0;
  const safeGoal = goalIdx >= 0 ? goalIdx : day.spots.length - 1;
  if (safeStart <= safeGoal) {
    return day.spots.slice(safeStart, safeGoal + 1);
  }
  return day.spots.slice(safeGoal, safeStart + 1);
}
