import { describe, expect, it } from "vitest";
import {
  computeDaySummary,
  estimateArterialDistanceKm,
  formatTransitCompact,
  formatTransitLines,
  formatTransitSummary,
  generateArterialDraftOrder,
  getPrivacyDisplaySpots,
  haversineKm,
  reorderMiddleSpot,
  swapRouteEndpoint,
} from "../src/domain/distance";
import { createSamplePlanV1 } from "../src/domain/sampleTrips";

describe("distance and route ordering (C -> A)", () => {
  it("computes distance strictly on distance-based arterial factor (no speed)", () => {
    const a = { lat: 35.3388, lng: 139.4877 };
    const b = { lat: 35.3046, lng: 139.4822 };
    const straight = haversineKm(a, b);
    const arterial = estimateArterialDistanceKm(a, b, "rental_car");
    expect(straight).toBeGreaterThan(3.5);
    expect(straight).toBeLessThan(4.2);
    expect(arterial).toBeCloseTo(straight * 1.28, 1);
  });

  it("keeps Start and Goal pinned during arterial draft generation (C)", () => {
    const sample = createSamplePlanV1();
    const day = sample.days[0];
    // Shuffle middle spots intentionally into a zig-zag order
    const zigZag = {
      ...day,
      spots: [
        day.spots[0],
        day.spots[3],
        day.spots[1],
        day.spots[2],
        day.spots[4],
      ],
    };

    const reordered = generateArterialDraftOrder(zigZag);
    expect(reordered.orderMode).toBe("auto_arterial");
    expect(reordered.spots[0].id).toBe(day.spots[0].id);
    expect(reordered.spots[reordered.spots.length - 1].id).toBe(
      day.spots[day.spots.length - 1].id
    );

    const zigKm = computeDaySummary(zigZag, "rental_car").totalArterialKm;
    const optKm = computeDaySummary(reordered, "rental_car").totalArterialKm;
    expect(optKm).toBeLessThanOrEqual(zigKm);
  });

  it("switches to manual primary mode on reorder and ignores pinned endpoints", () => {
    const day = createSamplePlanV1().days[0];
    const moved = reorderMiddleSpot(day, 1, 2);
    expect(moved.orderMode).toBe("manual");
    expect(moved.spots[1].id).toBe(day.spots[2].id);
    expect(moved.spots[2].id).toBe(day.spots[1].id);
    // Start and Goal unchanged
    expect(moved.spots[0].id).toBe(day.spots[0].id);
    expect(moved.spots[moved.spots.length - 1].id).toBe(
      day.spots[day.spots.length - 1].id
    );

    // Attempting to move Start (index 0) is rejected
    const unchanged = reorderMiddleSpot(day, 0, 2);
    expect(unchanged.spots.map((s) => s.id)).toEqual(day.spots.map((s) => s.id));
  });

  it("supports explicit Start/Goal swap and privacy display overrides", () => {
    const day = createSamplePlanV1().days[0];
    const swapped = swapRouteEndpoint(day, "start", day.spots[1].id);
    expect(swapped.spots[0].id).toBe(day.spots[1].id);
    expect(swapped.orderMode).toBe("manual");

    const masked = {
      ...day,
      displayStartSpotId: day.spots[1].id,
      displayGoalSpotId: day.spots[3].id,
    };
    const visible = getPrivacyDisplaySpots(masked);
    expect(visible.map((s) => s.id)).toEqual([
      day.spots[1].id,
      day.spots[2].id,
      day.spots[3].id,
    ]);
  });

  it("resolves per-leg transport override while inheriting base transport", () => {
    const sample = createSamplePlanV1();
    const summary = computeDaySummary(
      sample.days[0],
      sample.prepare.baseTransport
    );
    expect(summary.legs[0].transport).toBe("rental_car");
    expect(summary.legs[0].isOverridden).toBe(false);
    expect(summary.legs[1].transport).toBe("bicycle");
    expect(summary.legs[1].isOverridden).toBe(true);
  });

  it("formats transit train service name, boarding/alighting stations, and time memo", () => {
    const formatted = formatTransitSummary({
      serviceName: "のぞみ 15号",
      fromStation: "東京駅",
      toStation: "京都駅",
      departureTime: "09:00",
      arrivalTime: "11:11",
    });
    expect(formatted).toBe("のぞみ 15号 （東京駅 → 京都駅 · 09:00→11:11）");

    const sample = createSamplePlanV1();
    const day2Summary = computeDaySummary(
      sample.days[1],
      sample.prepare.baseTransport
    );
    const transitLeg = day2Summary.legs.find((l) => l.transport === "transit");
    expect(transitLeg?.transitDetail?.serviceName).toBe("特急 湘南4号");
    expect(transitLeg?.transitDetail?.fromStation).toBe("逗子駅");
    expect(transitLeg?.transitDetail?.toStation).toBe("藤沢駅");
  });

  it("supports multi-segment transit routes with transfers", () => {
    const detail = {
      serviceName: "のぞみ 15号",
      fromStation: "東京駅",
      toStation: "京都駅",
      segments: [
        {
          id: "s1",
          serviceName: "のぞみ 15号",
          fromStation: "東京駅",
          toStation: "京都駅",
          departureTime: "09:00",
          arrivalTime: "11:11",
        },
        {
          id: "s2",
          serviceName: "地下鉄烏丸線",
          fromStation: "京都駅",
          toStation: "四条駅",
          departureTime: "11:20",
          arrivalTime: "11:24",
        },
      ],
    };

    const lines = formatTransitLines(detail);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain("のぞみ 15号");
    expect(lines[1]).toContain("地下鉄烏丸線");
    expect(formatTransitSummary(detail)).toContain("🔁");
    expect(formatTransitCompact(detail)).toBe(
      "のぞみ 15号 → 地下鉄烏丸線（東京駅→四条駅） [乗換1回]"
    );
  });
});
