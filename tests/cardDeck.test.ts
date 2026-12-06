import { describe, expect, it } from "vitest";
import { buildCardDeck, buildShareCaption } from "../src/domain/cardDeck";
import {
  createSampleActualDraft,
  createSamplePlanV1,
} from "../src/domain/sampleTrips";

describe("trip card deck hybrid pagination (n + 1 & m > one_page_max split)", () => {
  it("generates n + 1 slides (Index + Day 1 + Day 2) when each day is within one_page_max", () => {
    const v1 = createSamplePlanV1(); // Day 1: 5 spots, Day 2: 5 spots
    const slides = buildCardDeck({
      snapshot: v1,
      versionTag: "v1",
      onePageMax: 6,
    });
    expect(slides).toHaveLength(3);
    expect(slides[0].kind).toBe("index");
    expect(slides[1].pageLabel).toBe("Day 1");
    expect(slides[2].pageLabel).toBe("Day 2");
  });

  it("auto-splits only days exceeding one_page_max into (1/2), (2/2)", () => {
    const actual = createSampleActualDraft(); // Day 1: 6 spots, Day 2: 5 spots
    // Set onePageMax = 5 so Day 1 (6 > 5) splits into 2 slides while Day 2 (5 <= 5) stays 1 slide
    const slides = buildCardDeck({
      snapshot: actual,
      versionTag: "v2",
      onePageMax: 5,
    });
    expect(slides).toHaveLength(4);
    expect(slides.map((s) => s.pageLabel)).toEqual([
      "INDEX",
      "Day 1 (1/2)",
      "Day 1 (2/2)",
      "Day 2",
    ]);
  });

  it("respects privacy display start/goal overrides in card deck and caption", () => {
    const v1 = createSamplePlanV1();
    const masked = {
      ...v1,
      days: [
        {
          ...v1.days[0],
          displayStartSpotId: v1.days[0].spots[1].id,
          displayGoalSpotId: v1.days[0].spots[3].id,
        },
        v1.days[1],
      ],
    };
    const slides = buildCardDeck({
      snapshot: masked,
      versionTag: "v1",
      onePageMax: 6,
    });
    expect(slides[0].kind === "index" && slides[0].privacyMasked).toBe(true);
    const caption = buildShareCaption({
      snapshot: masked,
      versionTag: "v1",
      slides,
    });
    expect(caption).not.toContain("藤沢駅南口 レンタカー拠点");
    expect(caption).toContain("片瀬江ノ島 弁天橋");
  });

  it("includes transit train service and station route in day slide and caption", () => {
    const v1 = createSamplePlanV1();
    const slides = buildCardDeck({
      snapshot: v1,
      versionTag: "v1",
      onePageMax: 6,
    });
    const day2Slide = slides[2];
    expect(day2Slide.kind).toBe("day");
    if (day2Slide.kind === "day") {
      const legLabels = day2Slide.spots
        .map((s) => s.nextLegLabel ?? "")
        .join(" ");
      expect(legLabels).toContain("特急 湘南4号");
      expect(legLabels).toContain("逗子駅 → 藤沢駅");
    }
    const caption = buildShareCaption({
      snapshot: v1,
      versionTag: "v1",
      slides,
    });
    expect(caption).toContain("特急 湘南4号");
    expect(caption).toContain("逗子駅 → 藤沢駅");
  });

  it("renders multi-transfer summary on day slide and numbered transfer lines in caption", () => {
    const actual = createSampleActualDraft(); // Day 2 has 1 transfer (京急バス → 特急 踊り子10号)
    const slides = buildCardDeck({
      snapshot: actual,
      versionTag: "v2",
      onePageMax: 6,
    });
    const day2Slide = slides[2];
    expect(day2Slide.kind).toBe("day");
    if (day2Slide.kind === "day") {
      const legLabels = day2Slide.spots
        .map((s) => s.nextLegLabel ?? "")
        .join(" ");
      expect(legLabels).toContain("乗換1回");
      expect(legLabels).toContain("京急バス 逗12系統 → 特急 踊り子10号");
    }
    const caption = buildShareCaption({
      snapshot: actual,
      versionTag: "v2",
      slides,
    });
    expect(caption).toContain("乗換1回");
    expect(caption).toContain("1. 京急バス 逗12系統");
    expect(caption).toContain("2. 特急 踊り子10号");
  });
});
