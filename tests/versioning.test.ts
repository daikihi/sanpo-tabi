import { describe, expect, it } from "vitest";
import {
  createInitialStore,
  createSampleActualDraft,
  createSamplePlanV1,
} from "../src/domain/sampleTrips";
import {
  commitPrepareDraft,
  detectDriftBadges,
  isDraftDirty,
  mergeVectorClocks,
} from "../src/domain/versioning";

describe("versioning (prepare -> v1/v2), VectorClock, and drift badges", () => {
  it("keeps edits in prepare until explicitly committed and updates VectorClock", () => {
    const store = createInitialStore("client-uuid-alpha");
    expect(store.commits).toHaveLength(1);
    expect(store.commits[0].tag).toBe("v1");
    expect(isDraftDirty(store)).toBe(true);

    const committed = commitPrepareDraft(
      store,
      "現地での寄り道込み v2",
      "2026-10-19T18:00:00.000Z"
    );
    expect(committed.commits).toHaveLength(2);
    expect(committed.commits[1].tag).toBe("v2");
    expect(committed.vectorClock["client-uuid-alpha"].counter).toBe(2);
    expect(committed.vectorClock["client-uuid-alpha"].timestamp).toBe(
      "2026-10-19T18:00:00.000Z"
    );
    expect(isDraftDirty(committed)).toBe(false);
  });

  it("detects added spot, longer stay, and reordered stops as drift badges", () => {
    const v1 = createSamplePlanV1();
    const v2 = createSampleActualDraft();
    const badges = detectDriftBadges(v1, v2);

    expect(badges.some((b) => b.kind === "added")).toBe(true);
    expect(badges.some((b) => b.kind === "stay_longer")).toBe(true);
    expect(badges.some((b) => b.kind === "reordered")).toBe(true);
  });

  it("merges vector clocks keeping highest counter per fixed UUID", () => {
    const s1 = createInitialStore("uuid-a");
    const s2 = createInitialStore("uuid-b");
    const merged = mergeVectorClocks(s1.vectorClock, s2.vectorClock);
    expect(Object.keys(merged).sort()).toEqual(["uuid-a", "uuid-b"]);
  });
});
