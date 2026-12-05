import {
  estimateArterialDistanceKm,
  formatTransitSummary,
  legKey,
  resolveLegTransport,
} from "./distance";
import {
  TRANSPORT_META,
  type DayPlan,
  type DriftBadge,
  type SanpoTabiStore,
  type Spot,
  type TraveledRoutePoint,
  type TraveledRouteRecord,
  type TripCommit,
  type TripSnapshot,
  type VectorClock,
} from "./types";

export function cloneSnapshot(snapshot: TripSnapshot): TripSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as TripSnapshot;
}

export function hashSnapshot(snapshot: TripSnapshot): string {
  const text = JSON.stringify({
    title: snapshot.title,
    subtitle: snapshot.subtitle,
    moodCopy: snapshot.moodCopy,
    prepare: snapshot.prepare,
    days: snapshot.days,
    traveledRoute: snapshot.traveledRoute.spotIds,
  });
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

export function computeTraveledRoute(
  days: DayPlan[],
  baseTransport: TripSnapshot["prepare"]["baseTransport"],
  recordedAt = new Date().toISOString()
): TraveledRouteRecord {
  const points: TraveledRoutePoint[] = [];
  let totalDistanceKm = 0;

  for (const day of days) {
    const visitedSpots = day.spots.filter((s) => s.visited);
    for (let i = 0; i < visitedSpots.length; i++) {
      const sp = visitedSpots[i];
      points.push({
        spotId: sp.id,
        name: sp.name,
        dayIndex: day.dayIndex,
        location: sp.location,
      });
      if (i > 0) {
        const prev = visitedSpots[i - 1];
        const { transport } = resolveLegTransport(
          day,
          prev.id,
          sp.id,
          baseTransport
        );
        totalDistanceKm += estimateArterialDistanceKm(
          prev.location,
          sp.location,
          transport
        );
      }
    }
  }

  return {
    recordedAt,
    spotIds: points.map((p) => p.spotId),
    points,
    totalDistanceKm: Number(totalDistanceKm.toFixed(2)),
  };
}

export function refreshSnapshotTraveledRoute(
  snapshot: TripSnapshot,
  now = new Date().toISOString()
): TripSnapshot {
  return {
    ...snapshot,
    traveledRoute: computeTraveledRoute(
      snapshot.days,
      snapshot.prepare.baseTransport,
      now
    ),
    updatedAt: now,
  };
}

export function isDraftDirty(store: SanpoTabiStore): boolean {
  if (store.commits.length === 0) return true;
  const latest = store.commits[store.commits.length - 1];
  return hashSnapshot(store.draft) !== hashSnapshot(latest.snapshot);
}

/**
 * Commit the current `prepare` draft as the next immutable version (v1, v2, ...),
 * updating the client's VectorClock entry with (timestamp, blockHash, block).
 */
export function commitPrepareDraft(
  store: SanpoTabiStore,
  note: string,
  now = new Date().toISOString()
): SanpoTabiStore {
  const nextVersion =
    store.commits.length > 0
      ? store.commits[store.commits.length - 1].version + 1
      : 1;
  const tag = `v${nextVersion}`;
  const snapshot = cloneSnapshot(
    refreshSnapshotTraveledRoute(store.draft, now)
  );

  const commit: TripCommit = {
    version: nextVersion,
    tag,
    committedAt: now,
    note: note.trim() || `${tag} スナップショット`,
    authorClientId: store.clientId,
    snapshot,
    manualDriftBadges: [],
  };

  const prevEntry = store.vectorClock[store.clientId];
  const nextCounter = (prevEntry?.counter ?? 0) + 1;
  const nextClock: VectorClock = {
    ...store.vectorClock,
    [store.clientId]: {
      counter: nextCounter,
      timestamp: now,
      blockHash: hashSnapshot(snapshot),
      block: snapshot,
    },
  };

  return {
    ...store,
    draft: cloneSnapshot(snapshot),
    commits: [...store.commits, commit],
    vectorClock: nextClock,
    cardSettings: {
      ...store.cardSettings,
      targetVersion: tag,
    },
  };
}

export function mergeVectorClocks(
  local: VectorClock,
  incoming?: VectorClock
): VectorClock {
  if (!incoming) return { ...local };
  const merged: VectorClock = { ...local };
  for (const [uuid, entry] of Object.entries(incoming)) {
    const existing = merged[uuid];
    if (
      !existing ||
      entry.counter > existing.counter ||
      (entry.counter === existing.counter && entry.timestamp > existing.timestamp)
    ) {
      merged[uuid] = entry;
    }
  }
  return merged;
}

function flattenSpots(snapshot: TripSnapshot): Map<string, Spot> {
  const map = new Map<string, Spot>();
  for (const day of snapshot.days) {
    for (const spot of day.spots) {
      map.set(spot.id, spot);
    }
  }
  return map;
}

function spotKey(spot: Spot): string {
  return `${spot.dayIndex}:${spot.name.trim()}`;
}

/**
 * Automatically detect "予定(v1)と実際(v2)のズレ" short badges between two snapshots.
 */
export function detectDriftBadges(
  base: TripSnapshot,
  target: TripSnapshot
): DriftBadge[] {
  const badges: DriftBadge[] = [];
  const baseById = flattenSpots(base);
  const targetById = flattenSpots(target);

  const baseByKey = new Map<string, Spot>();
  const targetByKey = new Map<string, Spot>();
  baseById.forEach((s) => baseByKey.set(spotKey(s), s));
  targetById.forEach((s) => targetByKey.set(spotKey(s), s));

  // 1. Added spots
  for (const spot of targetById.values()) {
    if (!baseById.has(spot.id) && !baseByKey.has(spotKey(spot))) {
      badges.push({
        id: `auto-add-${spot.id}`,
        kind: "added",
        label: `+ 「${spot.name}」に寄り道`,
        detail: `Day ${spot.dayIndex} に予定外の立ち寄りを追加`,
        source: "auto",
      });
    }
  }

  // 2. Removed / skipped spots
  for (const spot of baseById.values()) {
    if (!targetById.has(spot.id) && !targetByKey.has(spotKey(spot))) {
      badges.push({
        id: `auto-rm-${spot.id}`,
        kind: "removed",
        label: `− 「${spot.name}」は見送り`,
        detail: `Day ${spot.dayIndex} の予定スポットをスキップ`,
        source: "auto",
      });
    }
  }

  // 3. Stay duration drift (>= 15 min)
  for (const targetSpot of targetById.values()) {
    const baseSpot =
      baseById.get(targetSpot.id) ?? baseByKey.get(spotKey(targetSpot));
    if (!baseSpot) continue;
    const diff = targetSpot.stayMinutes - baseSpot.stayMinutes;
    if (diff >= 15) {
      badges.push({
        id: `auto-stay-long-${targetSpot.id}`,
        kind: "stay_longer",
        label: `☕ ${targetSpot.name} +${diff}分のんびり`,
        detail: `滞在 ${baseSpot.stayMinutes}分 → ${targetSpot.stayMinutes}分`,
        source: "auto",
      });
    } else if (diff <= -15) {
      badges.push({
        id: `auto-stay-short-${targetSpot.id}`,
        kind: "stay_shorter",
        label: `⏱ ${targetSpot.name} ${diff}分サクッと`,
        detail: `滞在 ${baseSpot.stayMinutes}分 → ${targetSpot.stayMinutes}分`,
        source: "auto",
      });
    }
  }

  // 4. Per-day order, endpoint, and transport changes
  for (const targetDay of target.days) {
    const baseDay = base.days.find((d) => d.dayIndex === targetDay.dayIndex);
    if (!baseDay) continue;

    // Endpoint changes
    const baseStart = baseDay.spots[0]?.name;
    const targetStart = targetDay.spots[0]?.name;
    const baseGoal = baseDay.spots[baseDay.spots.length - 1]?.name;
    const targetGoal = targetDay.spots[targetDay.spots.length - 1]?.name;
    if (baseStart && targetStart && baseStart !== targetStart) {
      badges.push({
        id: `auto-start-${targetDay.dayIndex}`,
        kind: "endpoint_changed",
        label: `🚩 Day ${targetDay.dayIndex} 起点変更（${targetStart}）`,
        detail: `${baseStart} → ${targetStart}`,
        source: "auto",
      });
    }
    if (baseGoal && targetGoal && baseGoal !== targetGoal) {
      badges.push({
        id: `auto-goal-${targetDay.dayIndex}`,
        kind: "endpoint_changed",
        label: `🏁 Day ${targetDay.dayIndex} 終点変更（${targetGoal}）`,
        detail: `${baseGoal} → ${targetGoal}`,
        source: "auto",
      });
    }

    // Reorder detection among common spots
    const targetNames = targetDay.spots.map((s) => s.name);
    const commonBase = baseDay.spots
      .map((s) => s.name)
      .filter((name) => targetNames.includes(name));
    const commonTarget = targetNames.filter((name) =>
      commonBase.includes(name)
    );
    if (
      commonBase.length >= 2 &&
      commonBase.join("|") !== commonTarget.join("|")
    ) {
      badges.push({
        id: `auto-order-${targetDay.dayIndex}`,
        kind: "reordered",
        label: `🔀 Day ${targetDay.dayIndex} の巡り順をアレンジ`,
        detail: `${commonBase.join(" → ")} ⇒ ${commonTarget.join(" → ")}`,
        source: "auto",
      });
    }

    // Transport mode changes on matching legs
    for (let i = 0; i < targetDay.spots.length - 1; i++) {
      const from = targetDay.spots[i];
      const to = targetDay.spots[i + 1];
      const baseIdx = baseDay.spots.findIndex(
        (s) => s.id === from.id || s.name === from.name
      );
      if (
        baseIdx >= 0 &&
        baseIdx < baseDay.spots.length - 1 &&
        (baseDay.spots[baseIdx + 1].id === to.id ||
          baseDay.spots[baseIdx + 1].name === to.name)
      ) {
        const bFrom = baseDay.spots[baseIdx];
        const bTo = baseDay.spots[baseIdx + 1];
        const baseMode = resolveLegTransport(
          baseDay,
          bFrom.id,
          bTo.id,
          base.prepare.baseTransport
        ).transport;
        const targetMode = resolveLegTransport(
          targetDay,
          from.id,
          to.id,
          target.prepare.baseTransport
        ).transport;
        if (baseMode !== targetMode) {
          badges.push({
            id: `auto-mode-${targetDay.dayIndex}-${from.id}-${to.id}`,
            kind: "transport_changed",
            label: `${TRANSPORT_META[targetMode].icon} ${from.name}→${to.name}を${TRANSPORT_META[targetMode].shortLabel}へ`,
            detail: `${TRANSPORT_META[baseMode].label} → ${TRANSPORT_META[targetMode].label}`,
            source: "auto",
          });
        } else if (targetMode === "transit") {
          const baseTransit = formatTransitSummary(
            baseDay.legTransitDetails?.[legKey(bFrom.id, bTo.id)]
          );
          const targetTransit = formatTransitSummary(
            targetDay.legTransitDetails?.[legKey(from.id, to.id)]
          );
          if (baseTransit && targetTransit && baseTransit !== targetTransit) {
            badges.push({
              id: `auto-transit-${targetDay.dayIndex}-${from.id}-${to.id}`,
              kind: "transport_changed",
              label: `🚃 列車ルート変更（${targetTransit}）`,
              detail: `${baseTransit} → ${targetTransit}`,
              source: "auto",
            });
          }
        }
      }
    }
  }

  return badges;
}
