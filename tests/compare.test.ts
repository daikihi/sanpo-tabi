import { describe, expect, it } from "vitest";
import { compareSnapshots } from "../src/domain/compare";
import {
  createSampleAlternativeBundle,
  createSamplePlanV1,
} from "../src/domain/sampleTrips";

describe("multi-proposal comparison (Sum / Diff / Side-by-Side)", () => {
  it("computes common, current-only, and proposal-only spots across days", () => {
    const current = createSamplePlanV1();
    const alt = createSampleAlternativeBundle().snapshot;
    const res = compareSnapshots(current, alt);

    expect(res.commonSpotCount).toBeGreaterThan(0);
    expect(res.proposalOnlyCount).toBeGreaterThan(0);
    expect(res.sumDays).toHaveLength(2);
    expect(res.sideBySideDays).toHaveLength(2);
    expect(res.driftBadges.length).toBeGreaterThan(0);
  });
});
