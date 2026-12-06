import { createInitialStore } from "../domain/sampleTrips";
import { syncActiveTripIntoList } from "../domain/tripFactory";
import { mergeVectorClocks, refreshSnapshotTraveledRoute } from "../domain/versioning";
import type {
  ExportedTripBundle,
  ImportedProposal,
  SanpoTabiStore,
  TripSnapshot,
  TripWorkspaceEntry,
} from "../domain/types";

const STORAGE_KEY = "sanpo-tabi.store.v1";
const CLIENT_ID_KEY = "sanpo-tabi.client-uuid";

export function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (c) => {
    const r = Math.floor(Math.random() * 16);
    const v = c === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function getOrCreateClientId(): string {
  try {
    const existing = window.localStorage.getItem(CLIENT_ID_KEY);
    if (existing && existing.trim().length >= 8) {
      return existing.trim();
    }
    const created = generateUuid();
    window.localStorage.setItem(CLIENT_ID_KEY, created);
    return created;
  } catch {
    return generateUuid();
  }
}

function migrateStore(raw: unknown, clientId: string): SanpoTabiStore {
  const fallback = createInitialStore(clientId);
  if (!raw || typeof raw !== "object") {
    return fallback;
  }
  const obj = raw as Partial<SanpoTabiStore>;
  if (!obj.draft || !Array.isArray(obj.draft.days) || obj.draft.days.length === 0) {
    return fallback;
  }

  const draft = refreshSnapshotTraveledRoute(obj.draft);
  const commits = Array.isArray(obj.commits) ? obj.commits : fallback.commits;
  const vectorClock = obj.vectorClock ?? fallback.vectorClock;
  const cardSettings = {
    ...fallback.cardSettings,
    ...(obj.cardSettings ?? {}),
  };
  const importedProposal = obj.importedProposal ?? null;
  const activeTripId = obj.activeTripId || fallback.activeTripId;

  const migratedTrips: TripWorkspaceEntry[] =
    Array.isArray(obj.trips) && obj.trips.length > 0
      ? obj.trips.map((t) => ({
          ...t,
          draft: refreshSnapshotTraveledRoute(t.draft),
          cardSettings: {
            ...fallback.cardSettings,
            ...(t.cardSettings ?? {}),
          },
        }))
      : [
          {
            id: activeTripId,
            draft,
            commits,
            vectorClock,
            cardSettings,
            importedProposal,
          },
        ];

  return syncActiveTripIntoList({
    schemaVersion: 2,
    clientId: obj.clientId || clientId,
    activeTripId,
    trips: migratedTrips,
    draft,
    commits,
    vectorClock,
    cardSettings,
    importedProposal,
  });
}

export function loadStore(): SanpoTabiStore {
  const clientId = getOrCreateClientId();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = createInitialStore(clientId);
      saveStore(initial);
      return initial;
    }
    return migrateStore(JSON.parse(raw), clientId);
  } catch {
    return createInitialStore(clientId);
  }
}

export function saveStore(store: SanpoTabiStore): void {
  try {
    const synced = syncActiveTripIntoList(store);
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(synced));
  } catch {
    // Ignore quota errors in private mode
  }
}

export function resetStore(): SanpoTabiStore {
  const clientId = getOrCreateClientId();
  const initial = createInitialStore(clientId);
  saveStore(initial);
  return initial;
}

export function buildExportBundle(
  store: SanpoTabiStore,
  activeTag: string,
  snapshot: TripSnapshot
): ExportedTripBundle {
  return {
    format: "sanpo-tabi-bundle",
    schemaVersion: store.schemaVersion,
    exportedAt: new Date().toISOString(),
    clientId: store.clientId,
    label: `${snapshot.title} (${activeTag})`,
    activeTag,
    snapshot: refreshSnapshotTraveledRoute(snapshot),
    commits: store.commits,
    vectorClock: store.vectorClock,
  };
}

export function parseImportedBundle(
  rawText: string
):
  | { ok: true; proposal: ImportedProposal; fullBundle?: ExportedTripBundle }
  | { ok: false; error: string } {
  try {
    const parsed = JSON.parse(rawText) as Partial<ExportedTripBundle> & {
      draft?: TripSnapshot;
    };

    const snapshot = parsed.snapshot ?? parsed.draft;
    if (!snapshot || !Array.isArray(snapshot.days) || snapshot.days.length === 0) {
      return {
        ok: false,
        error: "有効な Sanpo-tabi JSON（days 配列）が見つかりませんでした。",
      };
    }

    const proposal: ImportedProposal = {
      label:
        parsed.label ||
        `${snapshot.title || "取り込み案"} (${parsed.activeTag || "JSON"})`,
      clientId: parsed.clientId || "imported-client",
      importedAt: new Date().toISOString(),
      snapshot: refreshSnapshotTraveledRoute(snapshot),
      vectorClock: parsed.vectorClock,
    };

    const fullBundle =
      parsed.format === "sanpo-tabi-bundle" && parsed.snapshot
        ? (parsed as ExportedTripBundle)
        : undefined;

    return { ok: true, proposal, fullBundle };
  } catch {
    return {
      ok: false,
      error: "JSONの解析に失敗しました。ファイル形式を確認してください。",
    };
  }
}

export function restoreStoreFromBundle(
  currentStore: SanpoTabiStore,
  bundle: ExportedTripBundle
): SanpoTabiStore {
  return {
    ...currentStore,
    draft: refreshSnapshotTraveledRoute(bundle.snapshot),
    commits:
      Array.isArray(bundle.commits) && bundle.commits.length > 0
        ? bundle.commits
        : currentStore.commits,
    vectorClock: mergeVectorClocks(currentStore.vectorClock, bundle.vectorClock),
  };
}
