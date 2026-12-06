export type TransportMode =
  | "rental_car"
  | "bicycle"
  | "walk"
  | "transit"
  | "car";

export interface TransportMeta {
  id: TransportMode;
  label: string;
  shortLabel: string;
  icon: string;
  isCarBased: boolean;
  roadFactor: number;
}

export const TRANSPORT_META: Record<TransportMode, TransportMeta> = {
  rental_car: {
    id: "rental_car",
    label: "レンタカー",
    shortLabel: "レンタカー",
    icon: "🚗",
    isCarBased: true,
    roadFactor: 1.28,
  },
  car: {
    id: "car",
    label: "マイカー・車",
    shortLabel: "車",
    icon: "🚙",
    isCarBased: true,
    roadFactor: 1.28,
  },
  bicycle: {
    id: "bicycle",
    label: "自転車",
    shortLabel: "自転車",
    icon: "🚲",
    isCarBased: false,
    roadFactor: 1.22,
  },
  walk: {
    id: "walk",
    label: "徒歩",
    shortLabel: "徒歩",
    icon: "🚶",
    isCarBased: false,
    roadFactor: 1.18,
  },
  transit: {
    id: "transit",
    label: "電車・バス",
    shortLabel: "公共交通",
    icon: "🚃",
    isCarBased: false,
    roadFactor: 1.25,
  },
};

export const TRANSPORT_LIST: TransportMeta[] = [
  TRANSPORT_META.rental_car,
  TRANSPORT_META.bicycle,
  TRANSPORT_META.walk,
  TRANSPORT_META.transit,
  TRANSPORT_META.car,
];

export interface GeoPoint {
  lat: number;
  lng: number;
}

export type SpotCategory =
  | "station"
  | "cafe"
  | "scenery"
  | "food"
  | "shop"
  | "stay"
  | "spot";

export const SPOT_CATEGORY_ICONS: Record<SpotCategory, string> = {
  station: "🚉",
  cafe: "☕",
  scenery: "🌊",
  food: "🍽️",
  shop: "🛍️",
  stay: "🏡",
  spot: "📍",
};

export interface Spot {
  id: string;
  name: string;
  dayIndex: number;
  location: GeoPoint;
  stayMinutes: number;
  memo: string;
  category: SpotCategory;
  visited: boolean;
}

export type DayOrderMode = "auto_arterial" | "manual";

export interface TransitSegment {
  id: string;
  /** Train / bus service name, e.g. "のぞみ 15号", "特急 踊り子3号", "地下鉄烏丸線" */
  serviceName: string;
  /** Departure station / stop, e.g. "東京駅" */
  fromStation: string;
  /** Arrival station / stop, e.g. "京都駅" */
  toStation: string;
  /** Optional departure time memo, e.g. "09:00" (not used for speed calculation) */
  departureTime?: string;
  /** Optional arrival time memo, e.g. "11:11" */
  arrivalTime?: string;
  /** Optional platform / car / seat memo */
  memo?: string;
}

export interface TransitLegDetail {
  /** Legacy single-segment fields kept for backward compatibility */
  serviceName: string;
  fromStation: string;
  toStation: string;
  departureTime?: string;
  arrivalTime?: string;
  memo?: string;
  /** Ordered list of transit segments supporting 1 or more transfers */
  segments?: TransitSegment[];
}

export interface DayPlan {
  dayIndex: number;
  title: string;
  dateLabel: string;
  orderMode: DayOrderMode;
  spots: Spot[];
  /**
   * Privacy display start/goal overrides (selected from route spots).
   * When omitted, spots[0] and spots[spots.length - 1] are shown.
   */
  displayStartSpotId?: string;
  displayGoalSpotId?: string;
  /**
   * Key format: `${fromSpotId}->${toSpotId}`
   */
  legTransportOverrides: Record<string, TransportMode>;
  /**
   * Optional transit details (train name, boarding -> alighting stations, time memo)
   * keyed by `${fromSpotId}->${toSpotId}`.
   */
  legTransitDetails?: Record<string, TransitLegDetail>;
  /**
   * Soft daily time budget (minutes) used only for gentle margin hints.
   */
  targetBudgetMinutes: number;
}

export interface PrepareConfig {
  hasRentalCar: boolean;
  rentalCarMemo: string;
  baseTransport: TransportMode;
}

export interface TraveledRoutePoint {
  spotId: string;
  name: string;
  dayIndex: number;
  location: GeoPoint;
}

export interface TraveledRouteRecord {
  recordedAt: string;
  spotIds: string[];
  points: TraveledRoutePoint[];
  totalDistanceKm: number;
}

export interface TripSnapshot {
  title: string;
  subtitle: string;
  moodCopy: string;
  prepare: PrepareConfig;
  days: DayPlan[];
  traveledRoute: TraveledRouteRecord;
  updatedAt: string;
}

export type DriftBadgeKind =
  | "added"
  | "removed"
  | "reordered"
  | "stay_longer"
  | "stay_shorter"
  | "transport_changed"
  | "endpoint_changed"
  | "custom";

export interface DriftBadge {
  id: string;
  kind: DriftBadgeKind;
  label: string;
  detail?: string;
  source: "auto" | "manual";
}

export interface TripCommit {
  version: number;
  tag: string;
  committedAt: string;
  note: string;
  authorClientId: string;
  snapshot: TripSnapshot;
  manualDriftBadges: DriftBadge[];
}

export interface VectorClockEntry {
  counter: number;
  timestamp: string;
  blockHash: string;
  block: TripSnapshot;
}

export type VectorClock = Record<string, VectorClockEntry>;

export type CardAspectRatio = "4:5" | "1:1";
export type CardThemeId = "linen" | "film" | "craft" | "night" | "mint";
export type CardFontId = "rounded" | "serif" | "sans" | "mono";

export interface CardSettings {
  themeId: CardThemeId;
  fontId: CardFontId;
  aspectRatio: CardAspectRatio;
  onePageMax: number;
  targetVersion: "prepare" | string;
  showVersionBadge: boolean;
  showDriftBadges: boolean;
}

export interface ImportedProposal {
  label: string;
  clientId: string;
  importedAt: string;
  snapshot: TripSnapshot;
  vectorClock?: VectorClock;
}

export interface TripWorkspaceEntry {
  id: string;
  draft: TripSnapshot;
  commits: TripCommit[];
  vectorClock: VectorClock;
  cardSettings: CardSettings;
  importedProposal: ImportedProposal | null;
}

export interface SanpoTabiStore {
  schemaVersion: number;
  clientId: string;
  activeTripId: string;
  trips: TripWorkspaceEntry[];
  draft: TripSnapshot;
  commits: TripCommit[];
  vectorClock: VectorClock;
  cardSettings: CardSettings;
  importedProposal: ImportedProposal | null;
}

export interface ExportedTripBundle {
  format: "sanpo-tabi-bundle";
  schemaVersion: number;
  exportedAt: string;
  clientId: string;
  label: string;
  activeTag: string;
  snapshot: TripSnapshot;
  commits: TripCommit[];
  vectorClock: VectorClock;
}
