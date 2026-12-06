import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import {
  computeDaySummary,
  formatTransitSummary,
  generateArterialDraftOrder,
  getPrivacyDisplaySpots,
  getTransitSegments,
  legKey,
  reorderMiddleSpot,
  swapRouteEndpoint,
} from "../domain/distance";
import {
  searchPlaceByName,
  type PlaceSearchResult,
} from "../domain/geocoding";
import { TabiMapController } from "../map/mapView";
import {
  SPOT_CATEGORY_ICONS,
  TRANSPORT_LIST,
  TRANSPORT_META,
  type DayPlan,
  type Spot,
  type SpotCategory,
  type TransitLegDetail,
  type TransitSegment,
  type TransportMode,
  type TripSnapshot,
} from "../domain/types";
import type { MapFocusRequest } from "./App";

interface TimelineTabProps {
  draft: TripSnapshot;
  selectedDayIndex: number;
  onSelectDay: (dayIndex: number) => void;
  onUpdateDraft: (updater: (prev: TripSnapshot) => TripSnapshot) => void;
  onOpenInMap: (req: Omit<MapFocusRequest, "nonce">) => void;
  onNotify: (message: string) => void;
}

function buildGoogleMapsDirectionsUrl(
  from: Spot,
  to: Spot,
  mode: TransportMode
): string {
  const travelmode =
    mode === "walk"
      ? "walking"
      : mode === "bicycle"
        ? "bicycling"
        : mode === "transit"
          ? "transit"
          : "driving";
  const params = new URLSearchParams({
    api: "1",
    origin: `${from.location.lat},${from.location.lng}`,
    destination: `${to.location.lat},${to.location.lng}`,
    travelmode,
  });
  return `https://www.google.com/maps/dir/?${params.toString()}`;
}

const CATEGORY_OPTIONS: Array<{ value: SpotCategory; label: string }> = [
  { value: "spot", label: "📍 スポット" },
  { value: "cafe", label: "☕ カフェ" },
  { value: "food", label: "🍽️ ごはん" },
  { value: "scenery", label: "🌊 景色" },
  { value: "shop", label: "🛍️ お店" },
  { value: "station", label: "🚉 駅・拠点" },
  { value: "stay", label: "🏡 宿" },
];

export function TimelineTab({
  draft,
  selectedDayIndex,
  onSelectDay,
  onUpdateDraft,
  onOpenInMap,
  onNotify,
}: TimelineTabProps) {
  const [showEndpointEditor, setShowEndpointEditor] = useState(false);
  const [showInlineMap, setShowInlineMap] = useState(true);
  const [inlineMapError, setInlineMapError] = useState<string | null>(null);
  const [focusedLegLabel, setFocusedLegLabel] = useState<string | null>(null);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);

  const inlineMapContainerRef = useRef<HTMLDivElement | null>(null);
  const inlineMapCardRef = useRef<HTMLDivElement | null>(null);
  const inlineMapCtrlRef = useRef<TabiMapController | null>(null);
  const prevDayKeyRef = useRef<string>("");

  // Add spot form state
  const [newName, setNewName] = useState("");
  const [newStay, setNewStay] = useState("45");
  const [newCategory, setNewCategory] = useState<SpotCategory>("cafe");
  const [newMemo, setNewMemo] = useState("");
  const [newLat, setNewLat] = useState("35.3085");
  const [newLng, setNewLng] = useState("139.5320");
  const [placeQuery, setPlaceQuery] = useState("");
  const [placeSearching, setPlaceSearching] = useState(false);
  const [placeSearchError, setPlaceSearchError] = useState<string | null>(null);
  const [placeResults, setPlaceResults] = useState<PlaceSearchResult[]>([]);

  const activeDay: DayPlan =
    draft.days.find((d) => d.dayIndex === selectedDayIndex) ?? draft.days[0];
  const summary = computeDaySummary(activeDay, draft.prepare.baseTransport);
  const visiblePrivacySpots = getPrivacyDisplaySpots(activeDay);
  const isPrivacyMasked = visiblePrivacySpots.length < activeDay.spots.length;

  useEffect(() => {
    if (!showInlineMap) {
      inlineMapCtrlRef.current?.destroy();
      inlineMapCtrlRef.current = null;
      return;
    }
    const el = inlineMapContainerRef.current;
    if (!el) return;

    const ctrl = new TabiMapController({
      container: el,
      days: draft.days,
      baseTransport: draft.prepare.baseTransport,
      selectedDayIndex: activeDay.dayIndex,
      showTraveledOverlay: true,
      interactivePick: false,
      onError: (msg) => setInlineMapError(msg),
    });
    inlineMapCtrlRef.current = ctrl;

    return () => {
      ctrl.destroy();
      inlineMapCtrlRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [showInlineMap]);

  useEffect(() => {
    const dayKey = `${activeDay.dayIndex}:${activeDay.spots[0]?.id ?? ""}`;
    const viewChanged = prevDayKeyRef.current !== dayKey;
    prevDayKeyRef.current = dayKey;
    if (viewChanged) {
      setFocusedLegLabel(null);
      inlineMapCtrlRef.current?.clearHighlight();
      const anchor = activeDay.spots[0]?.location;
      if (anchor) {
        setNewLat((anchor.lat + 0.005).toFixed(4));
        setNewLng((anchor.lng + 0.005).toFixed(4));
      }
    }
    inlineMapCtrlRef.current?.update(
      draft.days,
      draft.prepare.baseTransport,
      activeDay.dayIndex,
      true,
      viewChanged
    );
  }, [draft.days, draft.prepare.baseTransport, activeDay.dayIndex, activeDay.spots]);

  const handleFocusSpotOnInlineMap = (spot: Spot) => {
    if (!showInlineMap) {
      setShowInlineMap(true);
      window.setTimeout(() => {
        inlineMapCtrlRef.current?.focusSpot(spot);
      }, 250);
    } else {
      inlineMapCtrlRef.current?.focusSpot(spot);
    }
    setFocusedLegLabel(`📍 ${spot.name}`);
    inlineMapCardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const handleFocusLegOnInlineMap = (from: Spot, to: Spot) => {
    const label = `${from.name} → ${to.name}`;
    if (!showInlineMap) {
      setShowInlineMap(true);
      window.setTimeout(() => {
        inlineMapCtrlRef.current?.focusLeg({
          from: from.location,
          to: to.location,
          label,
        });
      }, 250);
    } else {
      inlineMapCtrlRef.current?.focusLeg({
        from: from.location,
        to: to.location,
        label,
      });
    }
    setFocusedLegLabel(`🗺️ 区間ハイライト: ${label}`);
    inlineMapCardRef.current?.scrollIntoView({
      behavior: "smooth",
      block: "nearest",
    });
  };

  const updateActiveDay = (fn: (day: DayPlan) => DayPlan) => {
    onUpdateDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) =>
        d.dayIndex === activeDay.dayIndex ? fn(d) : d
      ),
    }));
  };

  const handleToggleRentalCar = (checked: boolean) => {
    onUpdateDraft((prev) => ({
      ...prev,
      prepare: {
        ...prev.prepare,
        hasRentalCar: checked,
        baseTransport: checked
          ? "rental_car"
          : prev.prepare.baseTransport === "rental_car"
            ? "walk"
            : prev.prepare.baseTransport,
      },
    }));
    onNotify(
      checked
        ? "事前の旅じたく：レンタカー利用を ON（基本の移動: レンタカー）にしました。"
        : "レンタカー利用を OFF にしました。"
    );
  };

  const handleBaseTransportChange = (mode: TransportMode) => {
    onUpdateDraft((prev) => ({
      ...prev,
      prepare: {
        ...prev.prepare,
        baseTransport: mode,
        hasRentalCar: mode === "rental_car" ? true : prev.prepare.hasRentalCar,
      },
    }));
  };

  const handleReorderAuto = () => {
    updateActiveDay((d) => generateArterialDraftOrder(d));
    onNotify(
      "起点・終点を固定し、幹線道路ベースの最短目安順（たたき台）で並べ直しました。"
    );
  };

  const handleMoveMiddle = (fromIdx: number, toIdx: number) => {
    if (
      fromIdx <= 0 ||
      fromIdx >= activeDay.spots.length - 1 ||
      toIdx <= 0 ||
      toIdx >= activeDay.spots.length - 1 ||
      fromIdx === toIdx
    ) {
      return;
    }
    updateActiveDay((d) => reorderMiddleSpot(d, fromIdx, toIdx));
    onNotify("手動カスタム順（プライマリ）として保持しました。");
  };

  const handleDragStart = (idx: number, e: DragEvent<HTMLDivElement>) => {
    if (idx === 0 || idx === activeDay.spots.length - 1) return;
    setDragIndex(idx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(idx));
  };

  const handleDragOver = (idx: number, e: DragEvent<HTMLLIElement>) => {
    if (dragIndex === null) return;
    if (idx === 0 || idx === activeDay.spots.length - 1) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverIndex(idx);
  };

  const handleDrop = (idx: number, e: DragEvent<HTMLLIElement>) => {
    e.preventDefault();
    if (dragIndex !== null && dragIndex !== idx) {
      handleMoveMiddle(dragIndex, idx);
    }
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleDragEnd = () => {
    setDragIndex(null);
    setDragOverIndex(null);
  };

  const handleLegTransportChange = (
    fromId: string,
    toId: string,
    value: string
  ) => {
    const key = legKey(fromId, toId);
    updateActiveDay((d) => {
      const next = { ...d.legTransportOverrides };
      if (value === "__base__") {
        delete next[key];
      } else {
        next[key] = value as TransportMode;
      }
      return { ...d, legTransportOverrides: next };
    });
  };

  const updateTransitSegments = (
    fromId: string,
    toId: string,
    updater: (segments: TransitSegment[]) => TransitSegment[]
  ) => {
    const key = legKey(fromId, toId);
    updateActiveDay((d) => {
      const existing = d.legTransitDetails?.[key];
      const baseSegments = getTransitSegments(existing);
      const initialList: TransitSegment[] =
        baseSegments.length > 0
          ? baseSegments
          : [
              {
                id: "seg-1",
                serviceName: "",
                fromStation: "",
                toStation: "",
                departureTime: "",
                arrivalTime: "",
                memo: "",
              },
            ];
      const nextSegments = updater(initialList);
      const first = nextSegments[0] ?? {
        id: "seg-1",
        serviceName: "",
        fromStation: "",
        toStation: "",
        departureTime: "",
        arrivalTime: "",
        memo: "",
      };
      const nextDetail: TransitLegDetail = {
        serviceName: first.serviceName,
        fromStation: first.fromStation,
        toStation: first.toStation,
        departureTime: first.departureTime,
        arrivalTime: first.arrivalTime,
        memo: first.memo,
        segments: nextSegments,
      };
      return {
        ...d,
        legTransitDetails: {
          ...(d.legTransitDetails ?? {}),
          [key]: nextDetail,
        },
      };
    });
  };

  const handleUpdateTransitSegment = (
    fromId: string,
    toId: string,
    segmentId: string,
    patch: Partial<TransitSegment>
  ) => {
    updateTransitSegments(fromId, toId, (segs) =>
      segs.map((s) => (s.id === segmentId ? { ...s, ...patch } : s))
    );
  };

  const handleAddTransferSegment = (fromId: string, toId: string) => {
    updateTransitSegments(fromId, toId, (segs) => {
      const prevLast = segs[segs.length - 1];
      return [
        ...segs,
        {
          id: `seg-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          serviceName: "",
          fromStation: prevLast?.toStation ?? "",
          toStation: "",
          departureTime: "",
          arrivalTime: "",
          memo: "",
        },
      ];
    });
    onNotify("乗換区間を追加しました（前の降車駅を引き継いでいます）。");
  };

  const handleRemoveTransferSegment = (
    fromId: string,
    toId: string,
    segmentId: string
  ) => {
    updateTransitSegments(fromId, toId, (segs) => {
      if (segs.length <= 1) return segs;
      return segs.filter((s) => s.id !== segmentId);
    });
  };

  const handleUpdateSpot = (spotId: string, patch: Partial<Spot>) => {
    // Note: updating stay/memo/visited NEVER reverts orderMode back to auto_arterial
    updateActiveDay((d) => ({
      ...d,
      spots: d.spots.map((s) => (s.id === spotId ? { ...s, ...patch } : s)),
    }));
  };

  const handleDeleteSpot = (spotId: string) => {
    if (activeDay.spots.length <= 2) {
      onNotify("起点と終点の2地点は最低限残してください。");
      return;
    }
    updateActiveDay((d) => ({
      ...d,
      spots: d.spots.filter((s) => s.id !== spotId),
      displayStartSpotId:
        d.displayStartSpotId === spotId ? undefined : d.displayStartSpotId,
      displayGoalSpotId:
        d.displayGoalSpotId === spotId ? undefined : d.displayGoalSpotId,
    }));
    onNotify("スポットを削除しました（下書きに反映）。");
  };

  const handleAddSpot = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;

    const stay = Math.max(0, Math.min(600, Number(newStay) || 30));
    const lat = Number(newLat);
    const lng = Number(newLng);
    const fallbackAnchor =
      activeDay.spots[Math.max(0, activeDay.spots.length - 2)]?.location ?? {
        lat: 35.3085,
        lng: 139.532,
      };

    const newSpot: Spot = {
      id: `spot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: trimmed,
      dayIndex: activeDay.dayIndex,
      location: {
        lat: Number.isFinite(lat) ? lat : fallbackAnchor.lat + 0.004,
        lng: Number.isFinite(lng) ? lng : fallbackAnchor.lng + 0.004,
      },
      stayMinutes: stay,
      memo: newMemo.trim(),
      category: newCategory,
      visited: false,
    };

    updateActiveDay((d) => {
      // Insert just before fixed Goal so Start & Goal stay pinned
      const insertAt = Math.max(1, d.spots.length - 1);
      const nextSpots = [...d.spots];
      nextSpots.splice(insertAt, 0, newSpot);
      return {
        ...d,
        spots: nextSpots,
      };
    });

    setNewName("");
    setNewMemo("");
    setPlaceQuery("");
    setPlaceResults([]);
    onNotify(
      `「${trimmed}」を Day ${activeDay.dayIndex}（終点の手前）に追加しました。`
    );
  };

  const handleSearchPlaceForSpot = async () => {
    if (!placeQuery.trim()) return;
    setPlaceSearching(true);
    setPlaceSearchError(null);
    const anchor = activeDay.spots[0]?.location;
    const res = await searchPlaceByName(placeQuery, anchor);
    setPlaceSearching(false);
    if (!res.ok) {
      setPlaceSearchError(res.error);
      setPlaceResults([]);
      return;
    }
    setPlaceResults(res.results);
    if (res.results.length === 0) {
      setPlaceSearchError(
        "候補が見つかりませんでした。駅名や施設名を少し変えて試すか、地図クリックで追加できます。"
      );
    }
  };

  const handleApplyPlaceResult = (item: PlaceSearchResult) => {
    setNewName(item.name);
    setNewLat(String(item.location.lat));
    setNewLng(String(item.location.lng));
    setPlaceResults([]);
    setPlaceSearchError(null);
    onNotify(`「${item.name}」の位置をフォームにセットしました。`);
  };

  const handleAddDay = () => {
    const nextIdx =
      draft.days.reduce((m, d) => Math.max(m, d.dayIndex), 0) + 1;
    const prevLast = draft.days[draft.days.length - 1];
    const anchor = prevLast?.spots[prevLast.spots.length - 1]?.location ?? {
      lat: 35.308,
      lng: 139.535,
    };
    const newDay: DayPlan = {
      dayIndex: nextIdx,
      title: `Day ${nextIdx} · 新しい旅のつづき`,
      dateLabel: `${nextIdx}日目`,
      orderMode: "auto_arterial",
      targetBudgetMinutes: 480,
      legTransportOverrides: {},
      spots: [
        {
          id: `d${nextIdx}-start-${Date.now()}`,
          name: prevLast?.spots[prevLast.spots.length - 1]?.name || "出発拠点",
          dayIndex: nextIdx,
          location: { ...anchor },
          stayMinutes: 15,
          memo: "この日の起点",
          category: "station",
          visited: false,
        },
        {
          id: `d${nextIdx}-goal-${Date.now() + 1}`,
          name: "帰着・ゴール拠点",
          dayIndex: nextIdx,
          location: { lat: anchor.lat + 0.015, lng: anchor.lng + 0.015 },
          stayMinutes: 20,
          memo: "この日の終点",
          category: "station",
          visited: false,
        },
      ],
    };
    onUpdateDraft((prev) => ({
      ...prev,
      days: [...prev.days, newDay],
    }));
    onSelectDay(nextIdx);
    onNotify(`Day ${nextIdx} を追加しました。`);
  };

  return (
    <div className="stack-lg">
      {/* Trip metadata & Prepare Base Transport */}
      <section className="card-soft" aria-labelledby="prepare-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">旅の基本セット · 下書き編集中</span>
            <h2 id="prepare-heading" className="section-title">
              旅のタイトルと事前の移動じたく
            </h2>
          </div>
          <span className="pill pill--soft">距離ベース · 速度非考慮</span>
        </div>

        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="trip-title-input">旅のタイトル</label>
            <input
              id="trip-title-input"
              type="text"
              value={draft.title}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, title: e.target.value }))
              }
            />
          </div>
          <div className="field">
            <label htmlFor="trip-subtitle-input">サブタイトル（任意）</label>
            <input
              id="trip-subtitle-input"
              type="text"
              value={draft.subtitle}
              onChange={(e) =>
                onUpdateDraft((prev) => ({ ...prev, subtitle: e.target.value }))
              }
            />
          </div>
        </div>

        <div className="prepare-transport-box">
          <div className="checkbox-row">
            <input
              id="prepare-rental-car"
              type="checkbox"
              checked={draft.prepare.hasRentalCar}
              onChange={(e) => handleToggleRentalCar(e.target.checked)}
            />
            <label htmlFor="prepare-rental-car">
              事前の旅じたく：レンタカーを使う（基本の移動手段をレンタカーにする）
            </label>
          </div>

          <div className="form-grid-2">
            <div className="field">
              <label htmlFor="base-transport-select">
                基本の移動手段（Base）
              </label>
              <select
                id="base-transport-select"
                value={draft.prepare.baseTransport}
                onChange={(e) =>
                  handleBaseTransportChange(e.target.value as TransportMode)
                }
              >
                {TRANSPORT_LIST.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.icon} {t.label}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="rental-memo-input">
                レンタカー期間・返却メモ
              </label>
              <input
                id="rental-memo-input"
                type="text"
                value={draft.prepare.rentalCarMemo}
                onChange={(e) =>
                  onUpdateDraft((prev) => ({
                    ...prev,
                    prepare: { ...prev.prepare, rentalCarMemo: e.target.value },
                  }))
                }
                placeholder="例: 駅レンタカー 10:00〜翌日18:00"
              />
            </div>
          </div>
          <p className="hint-text">
            各スポット間の区間ごとに、自転車（🚲）・徒歩（🚶）・電車（🚃 特急や新幹線の列車ルート入力つき）へ個別に切り替えられます。
          </p>
        </div>
      </section>

      {/* Day Switcher */}
      <div className="day-tabs" role="tablist" aria-label="旅の日程選択">
        {draft.days.map((day) => {
          const active = day.dayIndex === activeDay.dayIndex;
          return (
            <button
              key={day.dayIndex}
              type="button"
              role="tab"
              aria-selected={active}
              className={`day-tab ${active ? "is-active" : ""}`}
              onClick={() => onSelectDay(day.dayIndex)}
            >
              <span>Day {day.dayIndex}</span>
              <small>{day.spots.length}箇所</small>
            </button>
          );
        })}
        <button
          type="button"
          className="day-tab day-tab--add"
          onClick={handleAddDay}
        >
          ＋ 日を追加
        </button>
      </div>

      {/* Active Day Timeline & C->A Reordering */}
      <section className="card-soft" aria-labelledby="day-plan-heading">
        <div className="section-head">
          <div className="day-title-edit">
            <label htmlFor="day-title-input" className="visually-hidden">
              Day {activeDay.dayIndex} のタイトル
            </label>
            <input
              id="day-title-input"
              className="inline-title-input"
              value={activeDay.title}
              onChange={(e) =>
                updateActiveDay((d) => ({ ...d, title: e.target.value }))
              }
            />
            <h2 id="day-plan-heading" className="visually-hidden">
              {activeDay.title} のタイムライン
            </h2>
          </div>

          <div className="day-head-badges">
            <span
              className={`pill ${
                activeDay.orderMode === "manual"
                  ? "pill--manual"
                  : "pill--auto"
              }`}
            >
              {activeDay.orderMode === "manual"
                ? "A: 手動カスタム順（プライマリ保持）"
                : "C: 幹線道路ベース目安順"}
            </span>
            {isPrivacyMasked && (
              <span className="pill pill--privacy">
                🔒 公開Start/Goal差し替え中
              </span>
            )}
          </div>
        </div>

        {/* Summary metrics */}
        <div className="metric-strip">
          <div className="metric-item">
            <span className="metric-label">幹線道路ベース距離目安</span>
            <strong className="metric-value">
              約 {summary.totalArterialKm.toFixed(1)} km
            </strong>
            <small>直線合計 {summary.totalStraightKm.toFixed(1)} km</small>
          </div>
          <div className="metric-item">
            <span className="metric-label">合計滞在予定</span>
            <strong className="metric-value">{summary.totalStayMinutes} 分</strong>
            <small>
              {activeDay.spots.filter((s) => s.visited).length}/
              {activeDay.spots.length} 通過済み
            </small>
          </div>
          <div className="metric-item">
            <span className="metric-label">移動手段の内訳（距離）</span>
            <div className="transport-mini-list">
              {Object.entries(summary.byTransportKm).map(([mode, km]) => (
                <span key={mode} className="mini-chip">
                  {TRANSPORT_META[mode as TransportMode].icon}{" "}
                  {TRANSPORT_META[mode as TransportMode].shortLabel}{" "}
                  {Number(km).toFixed(1)}km
                </span>
              ))}
              {Object.keys(summary.byTransportKm).length === 0 && (
                <span className="mini-chip">区間なし</span>
              )}
            </div>
          </div>
        </div>

        {/* Gentle margin hint (unobtrusive) */}
        <div
          className={`margin-banner margin-banner--${summary.marginStatus}`}
          role="note"
        >
          <span className="margin-banner__icon" aria-hidden="true">
            {summary.marginStatus === "relaxed"
              ? "🌿"
              : summary.marginStatus === "balanced"
                ? "☕"
                : "⏳"}
          </span>
          <span>{summary.marginHint}</span>
        </div>

        {/* Mandatory arterial rough estimate & car disclaimer */}
        <div className="disclaimer-box" role="note">
          <strong>⚠️ ルート目安・車利用時のご注意（速度非考慮）</strong>
          <p>
            初期生成は単純な最短ルートではなく<strong>幹線道路ベースの最短目安（たたき台）</strong>です（オフライン・API非依存のため直線距離×道路係数で概算し、速度は考慮しません）。
            {summary.hasCarLeg
              ? " 車・レンタカー利用時は、実際の道路状況・一方通行・道幅・駐車可否などを必ず現地やカーナビソフト等で確認してください。"
              : " 詳細な経路や道路状況は現地や地図・カーナビソフト等で確認してください。"}
          </p>
        </div>

        {/* Action toolbar */}
        <div className="toolbar-row">
          <button
            type="button"
            className="btn btn--secondary"
            onClick={handleReorderAuto}
          >
            🧭 幹線道路ベースの最短目安で並べ直す (C)
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            aria-expanded={showInlineMap}
            aria-controls="inline-day-map-panel"
            onClick={() => setShowInlineMap((v) => !v)}
          >
            🗺️ {showInlineMap ? "ルート地図をたたむ" : "この日のルート地図を開く"}
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            aria-expanded={showEndpointEditor}
            aria-controls="endpoint-editor-panel"
            onClick={() => setShowEndpointEditor((v) => !v)}
          >
            🔒 起点・終点の差し替え（ルート / プライバシー表示）
          </button>
        </div>

        {/* Inline Synced Route Map (always reflects Day order & transport modes) */}
        {showInlineMap && (
          <div
            id="inline-day-map-panel"
            ref={inlineMapCardRef}
            className="inline-map-card"
          >
            <div className="inline-map-card__head">
              <div>
                <strong>
                  🗺️ Day {activeDay.dayIndex} の移動ルート地図（タイムラインと連動）
                </strong>
                {focusedLegLabel && (
                  <span className="pill pill--manual" style={{ marginLeft: 8 }}>
                    {focusedLegLabel}
                  </span>
                )}
              </div>
              <div className="toolbar-row">
                <button
                  type="button"
                  className="btn-mini"
                  onClick={() => {
                    setFocusedLegLabel(null);
                    inlineMapCtrlRef.current?.clearHighlight();
                    inlineMapCtrlRef.current?.fitToVisibleSpots();
                  }}
                >
                  全体を表示
                </button>
                <button
                  type="button"
                  className="btn-mini btn-mini--accent"
                  onClick={() =>
                    onOpenInMap({ dayIndex: activeDay.dayIndex })
                  }
                >
                  大きい地図で開く ↗
                </button>
              </div>
            </div>

            <div className="map-legend map-legend--compact">
              <span className="legend-chip">
                <span className="legend-line legend-line--car" /> 車・レンタカー
              </span>
              <span className="legend-chip">
                <span className="legend-line legend-line--bicycle" /> 自転車
              </span>
              <span className="legend-chip">
                <span className="legend-line legend-line--walk" /> 徒歩
              </span>
              <span className="legend-chip">
                <span className="legend-line legend-line--transit" /> 電車・バス
              </span>
            </div>

            {inlineMapError && (
              <p className="hint-text">{inlineMapError}</p>
            )}

            <div
              ref={inlineMapContainerRef}
              className="inline-map-box"
              role="region"
              aria-label={`Day ${activeDay.dayIndex} の連動ルート地図`}
            />
          </div>
        )}

        {/* Endpoint & Privacy Display Override Panel */}
        {showEndpointEditor && (
          <div id="endpoint-editor-panel" className="endpoint-panel">
            <h3>起点（Start）・終点（Goal）の明示的な差し替え</h3>
            <p className="hint-text">
              駅への帰着やレンタカー返却のため、起点・終点は通常固定されています。変更したいときだけ下記から差し替えられます。
            </p>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="route-start-swap">
                  ルート上の起点（Start）を差し替え
                </label>
                <select
                  id="route-start-swap"
                  value={activeDay.spots[0]?.id ?? ""}
                  onChange={(e) => {
                    updateActiveDay((d) =>
                      swapRouteEndpoint(d, "start", e.target.value)
                    );
                    onNotify("ルート上の起点（Start）を差し替えました。");
                  }}
                >
                  {activeDay.spots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="route-goal-swap">
                  ルート上の終点（Goal）を差し替え
                </label>
                <select
                  id="route-goal-swap"
                  value={activeDay.spots[activeDay.spots.length - 1]?.id ?? ""}
                  onChange={(e) => {
                    updateActiveDay((d) =>
                      swapRouteEndpoint(d, "goal", e.target.value)
                    );
                    onNotify("ルート上の終点（Goal）を差し替えました。");
                  }}
                >
                  {activeDay.spots.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <hr className="divider-soft" />

            <h3>プライバシー配慮：旅カード上の表示起点・終点</h3>
            <p className="hint-text">
              自宅や普段の拠点の露出を防ぐため、SNS・note向けの旅カードに表示する開始／終了地点を経路上から差し替えられます。
            </p>
            <div className="form-grid-2">
              <div className="field">
                <label htmlFor="privacy-start-select">
                  表示上の起点（Start）
                </label>
                <select
                  id="privacy-start-select"
                  value={activeDay.displayStartSpotId ?? ""}
                  onChange={(e) =>
                    updateActiveDay((d) => ({
                      ...d,
                      displayStartSpotId: e.target.value || undefined,
                    }))
                  }
                >
                  <option value="">そのまま（{activeDay.spots[0]?.name}）</option>
                  {activeDay.spots.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      #{idx + 1} {s.name} から表示
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="privacy-goal-select">
                  表示上の終点（Goal）
                </label>
                <select
                  id="privacy-goal-select"
                  value={activeDay.displayGoalSpotId ?? ""}
                  onChange={(e) =>
                    updateActiveDay((d) => ({
                      ...d,
                      displayGoalSpotId: e.target.value || undefined,
                    }))
                  }
                >
                  <option value="">
                    そのまま（
                    {activeDay.spots[activeDay.spots.length - 1]?.name}）
                  </option>
                  {activeDay.spots.map((s, idx) => (
                    <option key={s.id} value={s.id}>
                      #{idx + 1} {s.name} まで表示
                    </option>
                  ))}
                </select>
              </div>
            </div>
          </div>
        )}

        {/* Spot Cards + Point-to-Point Legs */}
        <ol className="timeline-list" role="list">
          {activeDay.spots.map((spot, idx) => {
            const isStart = idx === 0;
            const isGoal = idx === activeDay.spots.length - 1;
            const isFixed = isStart || isGoal;
            const nextLeg = summary.legs[idx];
            const isHiddenInCard = !visiblePrivacySpots.some(
              (v) => v.id === spot.id
            );

            return (
              <li
                key={spot.id}
                className={`timeline-item ${
                  dragOverIndex === idx ? "is-drag-over" : ""
                } ${dragIndex === idx ? "is-dragging" : ""}`}
                onDragOver={(e) => handleDragOver(idx, e)}
                onDrop={(e) => handleDrop(idx, e)}
              >
                <div
                  className={`spot-card ${
                    isFixed ? "spot-card--endpoint" : ""
                  } ${isHiddenInCard ? "spot-card--privacy-hidden" : ""}`}
                  draggable={!isFixed}
                  onDragStart={(e) => handleDragStart(idx, e)}
                  onDragEnd={handleDragEnd}
                >
                  <div className="spot-card__main">
                    <div className="spot-card__header">
                      <span
                        className={`spot-badge ${
                          isStart
                            ? "spot-badge--start"
                            : isGoal
                              ? "spot-badge--goal"
                              : ""
                        }`}
                      >
                        {isStart
                          ? "START · 固定"
                          : isGoal
                            ? "GOAL · 固定"
                            : `#${idx + 1}`}
                      </span>
                      <span className="spot-cat-icon" aria-hidden="true">
                        {SPOT_CATEGORY_ICONS[spot.category] ?? "📍"}
                      </span>
                      <input
                        aria-label={`スポット${idx + 1}の名前`}
                        className="spot-name-input"
                        value={spot.name}
                        onChange={(e) =>
                          handleUpdateSpot(spot.id, { name: e.target.value })
                        }
                      />
                      {isHiddenInCard && (
                        <span className="pill pill--privacy">カード非表示</span>
                      )}
                    </div>

                    <div className="spot-card__controls">
                      <label className="inline-field">
                        <span>滞在</span>
                        <input
                          type="number"
                          min={0}
                          max={600}
                          step={5}
                          value={spot.stayMinutes}
                          onChange={(e) =>
                            handleUpdateSpot(spot.id, {
                              stayMinutes: Math.max(
                                0,
                                Number(e.target.value) || 0
                              ),
                            })
                          }
                          className="stay-input"
                        />
                        <span>分</span>
                      </label>

                      <label className="visited-toggle">
                        <input
                          type="checkbox"
                          checked={spot.visited}
                          onChange={(e) =>
                            handleUpdateSpot(spot.id, {
                              visited: e.target.checked,
                            })
                          }
                        />
                        <span>通過済み</span>
                      </label>

                      <span className="coord-tag">
                        {spot.location.lat.toFixed(4)},{" "}
                        {spot.location.lng.toFixed(4)}
                      </span>

                      <button
                        type="button"
                        className="btn-mini"
                        onClick={() => handleFocusSpotOnInlineMap(spot)}
                      >
                        📍 地図で見る
                      </button>

                      {!isFixed && (
                        <button
                          type="button"
                          className="btn-icon-danger"
                          aria-label={`${spot.name}を削除`}
                          onClick={() => handleDeleteSpot(spot.id)}
                        >
                          削除
                        </button>
                      )}
                    </div>

                    <input
                      aria-label={`${spot.name}のひとことメモ`}
                      className="spot-memo-input"
                      value={spot.memo}
                      placeholder="ひとことメモ（風景・気になったお店など）"
                      onChange={(e) =>
                        handleUpdateSpot(spot.id, { memo: e.target.value })
                      }
                    />
                  </div>

                  {/* Right edge: ≡ handle for C->A manual reorder (middle spots only) */}
                  <div className="spot-card__handle-col">
                    {isFixed ? (
                      <span
                        className="lock-indicator"
                        title="起点・終点は固定されています"
                        aria-label="固定地点"
                      >
                        🔒
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          className="move-step-btn"
                          aria-label={`${spot.name}を1つ上へ移動`}
                          disabled={idx <= 1}
                          onClick={() => handleMoveMiddle(idx, idx - 1)}
                        >
                          ↑
                        </button>
                        <span
                          className="drag-handle"
                          title="ドラッグして順番を入れ替え（手動カスタム順へ移行）"
                          aria-hidden="true"
                        >
                          ≡
                        </span>
                        <button
                          type="button"
                          className="move-step-btn"
                          aria-label={`${spot.name}を1つ下へ移動`}
                          disabled={idx >= activeDay.spots.length - 2}
                          onClick={() => handleMoveMiddle(idx, idx + 1)}
                        >
                          ↓
                        </button>
                      </>
                    )}
                  </div>
                </div>

                {/* Point - Point Leg Transport Selector + Transit Train Route Editor */}
                {nextLeg && (
                  <div className="leg-connector">
                    <div className="leg-connector__line" aria-hidden="true" />
                    <div className="leg-connector__stack">
                      <div className="leg-connector__card">
                        <div className="leg-connector__info">
                          <span className="leg-distance">
                            {TRANSPORT_META[nextLeg.transport].icon} 約{" "}
                            <strong>{nextLeg.arterialKm.toFixed(1)} km</strong>
                            <small>
                              （直線 {nextLeg.straightKm.toFixed(1)}km · 速度非考慮）
                            </small>
                          </span>
                          <div className="leg-map-links">
                            <button
                              type="button"
                              className="btn-mini"
                              onClick={() =>
                                handleFocusLegOnInlineMap(
                                  nextLeg.from,
                                  nextLeg.to
                                )
                              }
                            >
                              🗺️ この区間を地図で見る
                            </button>
                            <a
                              href={buildGoogleMapsDirectionsUrl(
                                nextLeg.from,
                                nextLeg.to,
                                nextLeg.transport
                              )}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="btn-mini btn-mini--link"
                            >
                              Googleマップで実ルート確認 ↗
                            </a>
                          </div>
                        </div>
                        <label className="leg-mode-picker">
                          <span className="visually-hidden">
                            {nextLeg.from.name}から{nextLeg.to.name}の移動手段
                          </span>
                          <select
                            value={
                              nextLeg.isOverridden
                                ? nextLeg.transport
                                : "__base__"
                            }
                            onChange={(e) =>
                              handleLegTransportChange(
                                nextLeg.from.id,
                                nextLeg.to.id,
                                e.target.value
                              )
                            }
                          >
                            <option value="__base__">
                              基本（
                              {TRANSPORT_META[draft.prepare.baseTransport].shortLabel}
                              ）
                            </option>
                            {TRANSPORT_LIST.map((t) => (
                              <option key={t.id} value={t.id}>
                                区間切替: {t.icon} {t.label}
                              </option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {nextLeg.transport === "transit" && (() => {
                        const rawSegs = getTransitSegments(nextLeg.transitDetail);
                        const segments: TransitSegment[] =
                          rawSegs.length > 0
                            ? rawSegs
                            : [
                                {
                                  id: "seg-1",
                                  serviceName: "",
                                  fromStation: "",
                                  toStation: "",
                                  departureTime: "",
                                  arrivalTime: "",
                                  memo: "",
                                },
                              ];
                        const transferCount = Math.max(0, segments.length - 1);
                        return (
                          <div className="transit-detail-box">
                            <div className="transit-detail-box__head">
                              <div className="transit-head-row">
                                <strong>
                                  🚃 電車・バスルート詳細
                                  {transferCount > 0 && (
                                    <span
                                      className="pill pill--auto"
                                      style={{ marginLeft: 8 }}
                                    >
                                      乗換 {transferCount}回
                                    </span>
                                  )}
                                </strong>
                                <button
                                  type="button"
                                  className="btn-mini btn-mini--accent"
                                  onClick={() =>
                                    handleAddTransferSegment(
                                      nextLeg.from.id,
                                      nextLeg.to.id
                                    )
                                  }
                                >
                                  ＋ 乗換を追加
                                </button>
                              </div>
                              {formatTransitSummary(nextLeg.transitDetail) && (
                                <div className="transit-summary-line">
                                  {formatTransitSummary(nextLeg.transitDetail)}
                                </div>
                              )}
                            </div>

                            {segments.map((seg, segIdx) => (
                              <div key={seg.id} className="transit-segment-wrap">
                                {segIdx > 0 && (
                                  <div className="transfer-divider">
                                    <span>
                                      🔁 乗換 {segIdx}
                                      {seg.fromStation
                                        ? `（${seg.fromStation}）`
                                        : ""}
                                    </span>
                                  </div>
                                )}
                                <div className="transit-segment-card">
                                  <div className="transit-segment-card__top">
                                    <span className="spot-badge">
                                      乗車 {segIdx + 1}
                                    </span>
                                    <div
                                      className="suggestion-chips"
                                      aria-label="列車・路線の入力テンプレート"
                                    >
                                      {[
                                        "のぞみ 号",
                                        "特急 号",
                                        "JR普通・快速",
                                        "私鉄・地下鉄",
                                        "路線バス",
                                      ].map((preset) => (
                                        <button
                                          key={preset}
                                          type="button"
                                          className="suggestion-chip"
                                          onClick={() =>
                                            handleUpdateTransitSegment(
                                              nextLeg.from.id,
                                              nextLeg.to.id,
                                              seg.id,
                                              { serviceName: preset }
                                            )
                                          }
                                        >
                                          {preset}
                                        </button>
                                      ))}
                                    </div>
                                    {segments.length > 1 && (
                                      <button
                                        type="button"
                                        className="btn-icon-danger"
                                        aria-label={`乗車 ${segIdx + 1} を削除`}
                                        onClick={() =>
                                          handleRemoveTransferSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id
                                          )
                                        }
                                      >
                                        削除
                                      </button>
                                    )}
                                  </div>

                                  <div className="transit-grid">
                                    <div className="field">
                                      <label
                                        htmlFor={`transit-svc-${nextLeg.key}-${seg.id}`}
                                      >
                                        列車名・路線名
                                      </label>
                                      <input
                                        id={`transit-svc-${nextLeg.key}-${seg.id}`}
                                        type="text"
                                        placeholder="例: のぞみ 15号 / 地下鉄烏丸線"
                                        value={seg.serviceName}
                                        onChange={(e) =>
                                          handleUpdateTransitSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id,
                                            { serviceName: e.target.value }
                                          )
                                        }
                                      />
                                    </div>
                                    <div className="field">
                                      <label
                                        htmlFor={`transit-from-${nextLeg.key}-${seg.id}`}
                                      >
                                        どこから（乗車駅）
                                      </label>
                                      <input
                                        id={`transit-from-${nextLeg.key}-${seg.id}`}
                                        type="text"
                                        placeholder={
                                          segIdx === 0
                                            ? `例: ${nextLeg.from.name}`
                                            : "乗換駅名"
                                        }
                                        value={seg.fromStation}
                                        onChange={(e) =>
                                          handleUpdateTransitSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id,
                                            { fromStation: e.target.value }
                                          )
                                        }
                                      />
                                    </div>
                                    <div className="field">
                                      <label
                                        htmlFor={`transit-to-${nextLeg.key}-${seg.id}`}
                                      >
                                        どこへ（降車駅）
                                      </label>
                                      <input
                                        id={`transit-to-${nextLeg.key}-${seg.id}`}
                                        type="text"
                                        placeholder={
                                          segIdx === segments.length - 1
                                            ? `例: ${nextLeg.to.name}`
                                            : "次の乗換駅名"
                                        }
                                        value={seg.toStation}
                                        onChange={(e) =>
                                          handleUpdateTransitSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id,
                                            { toStation: e.target.value }
                                          )
                                        }
                                      />
                                    </div>
                                  </div>

                                  <div className="transit-grid-sub">
                                    <div className="field">
                                      <label
                                        htmlFor={`transit-dep-${nextLeg.key}-${seg.id}`}
                                      >
                                        出発時刻（任意）
                                      </label>
                                      <input
                                        id={`transit-dep-${nextLeg.key}-${seg.id}`}
                                        type="text"
                                        inputMode="numeric"
                                        placeholder="09:00"
                                        value={seg.departureTime ?? ""}
                                        onChange={(e) =>
                                          handleUpdateTransitSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id,
                                            { departureTime: e.target.value }
                                          )
                                        }
                                      />
                                    </div>
                                    <div className="field">
                                      <label
                                        htmlFor={`transit-arr-${nextLeg.key}-${seg.id}`}
                                      >
                                        到着時刻（任意）
                                      </label>
                                      <input
                                        id={`transit-arr-${nextLeg.key}-${seg.id}`}
                                        type="text"
                                        inputMode="numeric"
                                        placeholder="09:48"
                                        value={seg.arrivalTime ?? ""}
                                        onChange={(e) =>
                                          handleUpdateTransitSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id,
                                            { arrivalTime: e.target.value }
                                          )
                                        }
                                      />
                                    </div>
                                    <div className="field">
                                      <label
                                        htmlFor={`transit-memo-${nextLeg.key}-${seg.id}`}
                                      >
                                        ホーム・号車・乗換メモ（任意）
                                      </label>
                                      <input
                                        id={`transit-memo-${nextLeg.key}-${seg.id}`}
                                        type="text"
                                        placeholder="例: 14番線 / 5号車 窓側"
                                        value={seg.memo ?? ""}
                                        onChange={(e) =>
                                          handleUpdateTransitSegment(
                                            nextLeg.from.id,
                                            nextLeg.to.id,
                                            seg.id,
                                            { memo: e.target.value }
                                          )
                                        }
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>

        {/* Add Spot Form */}
        <form
          className="add-spot-form"
          onSubmit={handleAddSpot}
          aria-labelledby="add-spot-heading"
        >
          <h3 id="add-spot-heading">
            Day {activeDay.dayIndex} に立ち寄りスポットを追加
          </h3>

          <div className="place-search-box">
            <label htmlFor="spot-place-search" className="field-label-like">
              🔍 場所名・駅名で検索して位置を自動セット（OpenStreetMap）
            </label>
            <div className="inline-add-form" style={{ marginTop: 4 }}>
              <input
                id="spot-place-search"
                type="text"
                value={placeQuery}
                onChange={(e) => setPlaceQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    void handleSearchPlaceForSpot();
                  }
                }}
                placeholder="例: 清水寺、鴨川デルタ、鎌倉小町通り、金沢21世紀美術館"
              />
              <button
                type="button"
                className="btn btn--secondary"
                disabled={placeSearching}
                onClick={() => void handleSearchPlaceForSpot()}
              >
                {placeSearching ? "検索中..." : "場所を検索"}
              </button>
            </div>
            {placeSearchError && (
              <p className="hint-text">{placeSearchError}</p>
            )}
            {placeResults.length > 0 && (
              <ul className="place-search-results" role="list">
                {placeResults.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="place-result-btn"
                      onClick={() => handleApplyPlaceResult(item)}
                    >
                      <strong>{item.name}</strong>
                      <small>{item.displayName}</small>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="form-grid-3">
            <div className="field">
              <label htmlFor="new-spot-name">スポット名 *</label>
              <input
                id="new-spot-name"
                type="text"
                required
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                placeholder="例: 材木座のパン屋"
              />
            </div>
            <div className="field">
              <label htmlFor="new-spot-cat">カテゴリ</label>
              <select
                id="new-spot-cat"
                value={newCategory}
                onChange={(e) => setNewCategory(e.target.value as SpotCategory)}
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label htmlFor="new-spot-stay">滞在目安（分）</label>
              <input
                id="new-spot-stay"
                type="number"
                min={0}
                max={600}
                value={newStay}
                onChange={(e) => setNewStay(e.target.value)}
              />
            </div>
          </div>
          <div className="form-grid-3">
            <div className="field">
              <label htmlFor="new-spot-lat">緯度 (lat)</label>
              <input
                id="new-spot-lat"
                type="text"
                inputMode="decimal"
                value={newLat}
                onChange={(e) => setNewLat(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-spot-lng">経度 (lng)</label>
              <input
                id="new-spot-lng"
                type="text"
                inputMode="decimal"
                value={newLng}
                onChange={(e) => setNewLng(e.target.value)}
              />
            </div>
            <div className="field">
              <label htmlFor="new-spot-memo">メモ（任意）</label>
              <input
                id="new-spot-memo"
                type="text"
                value={newMemo}
                onChange={(e) => setNewMemo(e.target.value)}
                placeholder="気ままな寄り道メモ"
              />
            </div>
          </div>
          <div className="form-actions">
            <button type="submit" className="btn btn--primary">
              ＋ 終点の手前に追加
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => onOpenInMap({ dayIndex: activeDay.dayIndex })}
            >
              🗺️ 地図をクリックして場所を追加する
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
