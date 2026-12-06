import {
  computeDaySummary,
  formatTransitCompact,
  formatTransitLines,
  getPrivacyDisplaySpots,
  resolveLegTransport,
} from "./distance";
import {
  TRANSPORT_META,
  type DriftBadge,
  type Spot,
  type TransportMode,
  type TripSnapshot,
} from "./types";

export interface IndexCardSlide {
  kind: "index";
  id: string;
  pageLabel: string;
  title: string;
  subtitle: string;
  moodCopy: string;
  versionTag: string;
  dayCount: number;
  totalSpots: number;
  totalArterialKm: number;
  hasCarLeg: boolean;
  transportSummary: string[];
  dayPreviews: Array<{
    dayIndex: number;
    title: string;
    startName: string;
    goalName: string;
    spotCount: number;
    distanceKm: number;
  }>;
  driftBadges: string[];
  privacyMasked: boolean;
}

export interface DayCardSlide {
  kind: "day";
  id: string;
  pageLabel: string;
  dayIndex: number;
  dayTitle: string;
  dateLabel: string;
  partIndex: number;
  partTotal: number;
  versionTag: string;
  spots: Array<{
    orderNumber: number;
    spot: Spot;
    isStart: boolean;
    isGoal: boolean;
    nextLegLabel?: string;
  }>;
  dayTotalKm: number;
  dayStayMinutes: number;
  hasCarLeg: boolean;
  orderModeLabel: string;
  privacyMasked: boolean;
}

export type TripCardSlide = IndexCardSlide | DayCardSlide;

/**
 * Hybrid pagination rule:
 * - Base: 1 Index card + n Day cards (total n + 1)
 * - Auto-split: When a day's visible stop count m > onePageMax,
 *   split only that day into ceil(m / onePageMax) slides: Day X (1/2), Day X (2/2)...
 */
export function buildCardDeck(params: {
  snapshot: TripSnapshot;
  versionTag: string;
  onePageMax: number;
  driftBadges?: DriftBadge[];
}): TripCardSlide[] {
  const { snapshot, versionTag, driftBadges = [] } = params;
  const maxPerPage = Math.max(2, Math.min(12, Math.floor(params.onePageMax || 6)));

  const daySlides: DayCardSlide[] = [];
  const dayPreviews: IndexCardSlide["dayPreviews"] = [];
  const transportSet = new Set<TransportMode>();

  let totalSpots = 0;
  let totalArterialKm = 0;
  let anyCarLeg = false;
  let anyPrivacyMasked = false;

  for (const day of snapshot.days) {
    const summary = computeDaySummary(day, snapshot.prepare.baseTransport);
    totalArterialKm += summary.totalArterialKm;
    if (summary.hasCarLeg) anyCarLeg = true;

    for (const leg of summary.legs) {
      transportSet.add(leg.transport);
    }
    if (summary.legs.length === 0) {
      transportSet.add(snapshot.prepare.baseTransport);
    }

    const visibleSpots = getPrivacyDisplaySpots(day);
    const privacyMasked = visibleSpots.length < day.spots.length;
    if (privacyMasked) anyPrivacyMasked = true;

    totalSpots += visibleSpots.length;

    dayPreviews.push({
      dayIndex: day.dayIndex,
      title: day.title,
      startName: visibleSpots[0]?.name ?? "-",
      goalName: visibleSpots[visibleSpots.length - 1]?.name ?? "-",
      spotCount: visibleSpots.length,
      distanceKm: summary.totalArterialKm,
    });

    const totalParts = Math.max(1, Math.ceil(visibleSpots.length / maxPerPage));
    for (let part = 0; part < totalParts; part++) {
      const slice = visibleSpots.slice(
        part * maxPerPage,
        (part + 1) * maxPerPage
      );
      const slideSpots = slice.map((spot, idxInSlice) => {
        const globalIdx = part * maxPerPage + idxInSlice;
        const nextSpot = visibleSpots[globalIdx + 1];
        let nextLegLabel: string | undefined;
        if (nextSpot) {
          const leg = summary.legs.find(
            (l) => l.from.id === spot.id && l.to.id === nextSpot.id
          );
          const mode = leg
            ? leg.transport
            : resolveLegTransport(
                day,
                spot.id,
                nextSpot.id,
                snapshot.prepare.baseTransport
              ).transport;
          const km = leg ? leg.arterialKm : 0;
          const transitText =
            mode === "transit" ? formatTransitCompact(leg?.transitDetail) : "";
          nextLegLabel = transitText
            ? `${TRANSPORT_META[mode].icon} ${transitText} · 約${km.toFixed(1)}km`
            : `${TRANSPORT_META[mode].icon} ${TRANSPORT_META[mode].shortLabel} · 約${km.toFixed(1)}km`;
        }
        return {
          orderNumber: globalIdx + 1,
          spot,
          isStart: globalIdx === 0,
          isGoal: globalIdx === visibleSpots.length - 1,
          nextLegLabel,
        };
      });

      daySlides.push({
        kind: "day",
        id: `day-${day.dayIndex}-p${part + 1}`,
        pageLabel:
          totalParts > 1
            ? `Day ${day.dayIndex} (${part + 1}/${totalParts})`
            : `Day ${day.dayIndex}`,
        dayIndex: day.dayIndex,
        dayTitle: day.title,
        dateLabel: day.dateLabel,
        partIndex: part + 1,
        partTotal: totalParts,
        versionTag,
        spots: slideSpots,
        dayTotalKm: summary.totalArterialKm,
        dayStayMinutes: summary.totalStayMinutes,
        hasCarLeg: summary.hasCarLeg,
        orderModeLabel:
          day.orderMode === "manual"
            ? "手動カスタム順"
            : "幹線道路ベース目安順",
        privacyMasked,
      });
    }
  }

  const indexSlide: IndexCardSlide = {
    kind: "index",
    id: "index",
    pageLabel: "INDEX",
    title: snapshot.title,
    subtitle: snapshot.subtitle,
    moodCopy: snapshot.moodCopy,
    versionTag,
    dayCount: snapshot.days.length,
    totalSpots,
    totalArterialKm: Number(totalArterialKm.toFixed(1)),
    hasCarLeg: anyCarLeg,
    transportSummary: Array.from(transportSet).map(
      (m) => `${TRANSPORT_META[m].icon} ${TRANSPORT_META[m].shortLabel}`
    ),
    dayPreviews,
    driftBadges: driftBadges.slice(0, 4).map((b) => b.label),
    privacyMasked: anyPrivacyMasked,
  };

  return [indexSlide, ...daySlides];
}

export function buildShareCaption(params: {
  snapshot: TripSnapshot;
  versionTag: string;
  driftBadges?: DriftBadge[];
  slides: TripCardSlide[];
}): string {
  const { snapshot, versionTag, driftBadges = [], slides } = params;
  const indexSlide = slides[0] as IndexCardSlide | undefined;
  const lines: string[] = [];

  lines.push(`【${snapshot.title}】(${versionTag})`);
  if (snapshot.moodCopy.trim()) {
    lines.push(snapshot.moodCopy.trim());
  }
  lines.push("");

  for (const day of snapshot.days) {
    const visible = getPrivacyDisplaySpots(day);
    const summary = computeDaySummary(day, snapshot.prepare.baseTransport);
    lines.push(
      `■ ${day.title}（目安 ${summary.totalArterialKm.toFixed(1)}km / ${visible.length}箇所）`
    );
    lines.push(`  ${visible.map((s) => s.name).join(" → ")}`);
    for (const leg of summary.legs) {
      if (leg.transport !== "transit") continue;
      const tLines = formatTransitLines(leg.transitDetail);
      if (tLines.length === 1) {
        lines.push(`  🚃 ${tLines[0]}`);
      } else if (tLines.length > 1) {
        lines.push(`  🚃 乗換${tLines.length - 1}回:`);
        tLines.forEach((tl, idx) => {
          lines.push(`    ${idx + 1}. ${tl}`);
        });
      }
    }
  }

  if (driftBadges.length > 0) {
    lines.push("");
    lines.push("📝 予定と実際のズレメモ:");
    for (const badge of driftBadges.slice(0, 5)) {
      lines.push(`  ・${badge.label}`);
    }
  }

  lines.push("");
  lines.push(
    `全${slides.length}枚セット（合計目安 ${indexSlide?.totalArterialKm ?? 0}km ※距離ベース概算・速度非考慮）`
  );
  lines.push("#sanpotabi #旅ノート #時間の連なり #さんぽ旅");
  return lines.join("\n");
}
