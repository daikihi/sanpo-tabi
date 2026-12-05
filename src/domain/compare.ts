import { computeDaySummary } from "./distance";
import { detectDriftBadges } from "./versioning";
import type { DriftBadge, Spot, TripSnapshot } from "./types";

export type CompareMode = "sum" | "diff" | "side_by_side";

export interface SumDayEntry {
  dayIndex: number;
  combinedSpots: Array<{
    spot: Spot;
    origin: "both" | "current_only" | "proposal_only";
  }>;
  currentKm: number;
  proposalKm: number;
  combinedEstimateKm: number;
}

export interface ComparisonResult {
  driftBadges: DriftBadge[];
  currentTotalKm: number;
  proposalTotalKm: number;
  sumTotalKm: number;
  commonSpotCount: number;
  currentOnlyCount: number;
  proposalOnlyCount: number;
  sumDays: SumDayEntry[];
  sideBySideDays: Array<{
    dayIndex: number;
    currentSpots: Spot[];
    proposalSpots: Spot[];
    currentKm: number;
    proposalKm: number;
  }>;
}

export function computeTripTotalKm(snapshot: TripSnapshot): number {
  const sum = snapshot.days.reduce(
    (acc, day) =>
      acc + computeDaySummary(day, snapshot.prepare.baseTransport).totalArterialKm,
    0
  );
  return Number(sum.toFixed(2));
}

export function compareSnapshots(
  current: TripSnapshot,
  proposal: TripSnapshot
): ComparisonResult {
  const driftBadges = detectDriftBadges(current, proposal);
  const currentTotalKm = computeTripTotalKm(current);
  const proposalTotalKm = computeTripTotalKm(proposal);

  const dayNumbers = Array.from(
    new Set([
      ...current.days.map((d) => d.dayIndex),
      ...proposal.days.map((d) => d.dayIndex),
    ])
  ).sort((a, b) => a - b);

  let commonSpotCount = 0;
  let currentOnlyCount = 0;
  let proposalOnlyCount = 0;

  const sumDays: SumDayEntry[] = [];
  const sideBySideDays: ComparisonResult["sideBySideDays"] = [];

  for (const dayIndex of dayNumbers) {
    const curDay = current.days.find((d) => d.dayIndex === dayIndex);
    const propDay = proposal.days.find((d) => d.dayIndex === dayIndex);
    const curSpots = curDay?.spots ?? [];
    const propSpots = propDay?.spots ?? [];
    const curKm = curDay
      ? computeDaySummary(curDay, current.prepare.baseTransport).totalArterialKm
      : 0;
    const propKm = propDay
      ? computeDaySummary(propDay, proposal.prepare.baseTransport).totalArterialKm
      : 0;

    const propNameSet = new Set(propSpots.map((s) => s.name.trim()));
    const curNameSet = new Set(curSpots.map((s) => s.name.trim()));

    const combinedSpots: SumDayEntry["combinedSpots"] = [];

    for (const spot of curSpots) {
      const inBoth = propNameSet.has(spot.name.trim());
      if (inBoth) {
        commonSpotCount++;
        combinedSpots.push({ spot, origin: "both" });
      } else {
        currentOnlyCount++;
        combinedSpots.push({ spot, origin: "current_only" });
      }
    }

    for (const spot of propSpots) {
      if (!curNameSet.has(spot.name.trim())) {
        proposalOnlyCount++;
        combinedSpots.push({ spot, origin: "proposal_only" });
      }
    }

    sumDays.push({
      dayIndex,
      combinedSpots,
      currentKm: curKm,
      proposalKm: propKm,
      combinedEstimateKm: Number((curKm + propKm).toFixed(2)),
    });

    sideBySideDays.push({
      dayIndex,
      currentSpots: curSpots,
      proposalSpots: propSpots,
      currentKm: curKm,
      proposalKm: propKm,
    });
  }

  return {
    driftBadges,
    currentTotalKm,
    proposalTotalKm,
    sumTotalKm: Number((currentTotalKm + proposalTotalKm).toFixed(2)),
    commonSpotCount,
    currentOnlyCount,
    proposalOnlyCount,
    sumDays,
    sideBySideDays,
  };
}
