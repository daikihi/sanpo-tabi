import { describe, expect, it } from "vitest";
import { createInitialStore } from "../src/domain/sampleTrips";
import {
  addAndActivateTrip,
  createBlankTripEntry,
  deleteTripFromStore,
  switchActiveTrip,
} from "../src/domain/tripFactory";

describe("multi-trip creation, switching, and deletion", () => {
  it("creates a brand-new trip without erasing the existing sample trip", () => {
    const store = createInitialStore("client-uuid-test");
    expect(store.trips).toHaveLength(1);

    const kyoto = createBlankTripEntry({
      title: "京都・鴨川の2日旅",
      dayCount: 2,
      startName: "京都駅",
      goalName: "京都駅",
      baseLocation: { lat: 34.9858, lng: 135.7588 },
      baseTransport: "transit",
    });

    const added = addAndActivateTrip(store, kyoto);
    expect(added.trips).toHaveLength(2);
    expect(added.activeTripId).toBe(kyoto.id);
    expect(added.draft.title).toBe("京都・鴨川の2日旅");
    expect(added.draft.days).toHaveLength(2);
    expect(added.draft.days[0].spots[0].name).toBe("京都駅");

    // Switch back to original sample trip
    const back = switchActiveTrip(added, store.activeTripId);
    expect(back.draft.title).toBe("湘南・葉山 ゆるい2日旅");

    // Delete the added trip and confirm original remains intact
    const afterDelete = deleteTripFromStore(back, kyoto.id);
    expect(afterDelete.trips).toHaveLength(1);
    expect(afterDelete.draft.title).toBe("湘南・葉山 ゆるい2日旅");
  });
});
