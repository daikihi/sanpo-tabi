import { computeTraveledRoute } from "./versioning";
import type {
  DayPlan,
  GeoPoint,
  SanpoTabiStore,
  TransportMode,
  TripSnapshot,
  TripWorkspaceEntry,
} from "./types";

export interface CreateNewTripInput {
  title: string;
  subtitle?: string;
  dayCount: number;
  startName: string;
  goalName: string;
  baseLocation: GeoPoint;
  baseTransport: TransportMode;
  rentalCarMemo?: string;
}

export function createBlankTripEntry(
  input: CreateNewTripInput,
  now = new Date().toISOString()
): TripWorkspaceEntry {
  const safeDays = Math.max(1, Math.min(7, Math.floor(input.dayCount || 1)));
  const startLabel = input.startName.trim() || "出発拠点（駅・空港など）";
  const goalLabel = input.goalName.trim() || startLabel;
  const tripId = `trip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;

  const days: DayPlan[] = [];
  for (let i = 1; i <= safeDays; i++) {
    const isFirst = i === 1;
    const isLast = i === safeDays;
    const dayStartName = isFirst ? startLabel : `Day ${i} 出発地点`;
    const dayGoalName = isLast ? goalLabel : `Day ${i} 宿・ゴール`;
    const offset = (i - 1) * 0.008;

    days.push({
      dayIndex: i,
      title: `Day ${i} · ${input.title.trim() || "新しい旅"}`,
      dateLabel: `${i}日目`,
      orderMode: "auto_arterial",
      targetBudgetMinutes: 480,
      legTransportOverrides: {},
      legTransitDetails: {},
      spots: [
        {
          id: `${tripId}-d${i}-start`,
          name: dayStartName,
          dayIndex: i,
          location: {
            lat: Number((input.baseLocation.lat + offset).toFixed(5)),
            lng: Number((input.baseLocation.lng + offset).toFixed(5)),
          },
          stayMinutes: 15,
          memo: "この日の出発拠点（自宅の代わりに駅・空港などを設定）",
          category: "station",
          visited: false,
        },
        {
          id: `${tripId}-d${i}-goal`,
          name: dayGoalName,
          dayIndex: i,
          location: {
            lat: Number((input.baseLocation.lat + offset + 0.012).toFixed(5)),
            lng: Number((input.baseLocation.lng + offset + 0.014).toFixed(5)),
          },
          stayMinutes: 20,
          memo: isLast ? "旅のゴール・帰着拠点" : "この日の終点",
          category: isLast ? "station" : "stay",
          visited: false,
        },
      ],
    });
  }

  const draft: TripSnapshot = {
    title: input.title.trim() || "新しい旅ノート",
    subtitle: input.subtitle?.trim() || `${safeDays}日間のゆるい旅計画`,
    moodCopy: "",
    prepare: {
      hasRentalCar: input.baseTransport === "rental_car",
      rentalCarMemo: input.rentalCarMemo?.trim() || "",
      baseTransport: input.baseTransport,
    },
    days,
    traveledRoute: computeTraveledRoute(days, input.baseTransport, now),
    updatedAt: now,
  };

  return {
    id: tripId,
    draft,
    commits: [],
    vectorClock: {},
    cardSettings: {
      themeId: "linen",
      fontId: "rounded",
      aspectRatio: "4:5",
      onePageMax: 6,
      targetVersion: "prepare",
      showVersionBadge: true,
      showDriftBadges: true,
    },
    importedProposal: null,
  };
}

/**
 * Sync the currently active top-level workspace fields back into `store.trips`.
 */
export function syncActiveTripIntoList(store: SanpoTabiStore): SanpoTabiStore {
  const currentEntry: TripWorkspaceEntry = {
    id: store.activeTripId,
    draft: store.draft,
    commits: store.commits,
    vectorClock: store.vectorClock,
    cardSettings: store.cardSettings,
    importedProposal: store.importedProposal,
  };

  const exists = store.trips.some((t) => t.id === store.activeTripId);
  const nextTrips = exists
    ? store.trips.map((t) => (t.id === store.activeTripId ? currentEntry : t))
    : [...store.trips, currentEntry];

  return {
    ...store,
    trips: nextTrips,
  };
}

export function addAndActivateTrip(
  store: SanpoTabiStore,
  newEntry: TripWorkspaceEntry
): SanpoTabiStore {
  const synced = syncActiveTripIntoList(store);
  return {
    ...synced,
    activeTripId: newEntry.id,
    trips: [...synced.trips, newEntry],
    draft: newEntry.draft,
    commits: newEntry.commits,
    vectorClock: newEntry.vectorClock,
    cardSettings: newEntry.cardSettings,
    importedProposal: newEntry.importedProposal,
  };
}

export function switchActiveTrip(
  store: SanpoTabiStore,
  targetTripId: string
): SanpoTabiStore {
  if (targetTripId === store.activeTripId) return store;
  const synced = syncActiveTripIntoList(store);
  const target = synced.trips.find((t) => t.id === targetTripId);
  if (!target) return synced;
  return {
    ...synced,
    activeTripId: target.id,
    draft: target.draft,
    commits: target.commits,
    vectorClock: target.vectorClock,
    cardSettings: target.cardSettings,
    importedProposal: target.importedProposal,
  };
}

export function deleteTripFromStore(
  store: SanpoTabiStore,
  targetTripId: string
): SanpoTabiStore {
  const synced = syncActiveTripIntoList(store);
  if (synced.trips.length <= 1) return synced;
  const remaining = synced.trips.filter((t) => t.id !== targetTripId);
  if (remaining.length === synced.trips.length) return synced;

  const nextActive =
    synced.activeTripId === targetTripId
      ? remaining[0]
      : remaining.find((t) => t.id === synced.activeTripId) ?? remaining[0];

  return {
    ...synced,
    activeTripId: nextActive.id,
    trips: remaining,
    draft: nextActive.draft,
    commits: nextActive.commits,
    vectorClock: nextActive.vectorClock,
    cardSettings: nextActive.cardSettings,
    importedProposal: nextActive.importedProposal,
  };
}
