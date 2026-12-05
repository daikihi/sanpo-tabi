import { useEffect, useRef, useState, type FormEvent } from "react";
import { computeDaySummary } from "../domain/distance";
import { TabiMapController } from "../map/mapView";
import type { GeoPoint, Spot, TripSnapshot } from "../domain/types";
import type { MapFocusRequest } from "./App";

interface MapTabProps {
  draft: TripSnapshot;
  focusRequest: MapFocusRequest | null;
  onAddSpotFromMap: (dayIndex: number, spot: Spot) => void;
  onNotify: (message: string) => void;
}

export function MapTab({
  draft,
  focusRequest,
  onAddSpotFromMap,
  onNotify,
}: MapTabProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<TabiMapController | null>(null);

  const [selectedDay, setSelectedDay] = useState<number | "all">(
    focusRequest?.dayIndex ?? "all"
  );
  const [showTraveled, setShowTraveled] = useState(true);
  const [mapError, setMapError] = useState<string | null>(null);
  const [pickedPoint, setPickedPoint] = useState<GeoPoint | null>(null);

  const [targetDayIndex, setTargetDayIndex] = useState<number>(
    focusRequest?.dayIndex ?? draft.days[0]?.dayIndex ?? 1
  );
  const [spotName, setSpotName] = useState("");
  const [stayMinutes, setStayMinutes] = useState("40");

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const controller = new TabiMapController({
      container: el,
      days: draft.days,
      baseTransport: draft.prepare.baseTransport,
      selectedDayIndex: selectedDay,
      showTraveledOverlay: showTraveled,
      onPickLocation: (pt) => {
        setPickedPoint(pt);
      },
      onError: (msg) => {
        setMapError(msg);
      },
    });
    controllerRef.current = controller;

    return () => {
      controller.destroy();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    controllerRef.current?.update(
      draft.days,
      draft.prepare.baseTransport,
      selectedDay,
      showTraveled,
      true
    );
  }, [draft.days, draft.prepare.baseTransport, selectedDay, showTraveled]);

  useEffect(() => {
    if (!focusRequest) return;
    setSelectedDay(focusRequest.dayIndex);
    setTargetDayIndex(focusRequest.dayIndex);
  }, [focusRequest]);

  const handleAddPicked = (e: FormEvent) => {
    e.preventDefault();
    if (!pickedPoint || !spotName.trim()) return;
    const spot: Spot = {
      id: `map-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: spotName.trim(),
      dayIndex: targetDayIndex,
      location: pickedPoint,
      stayMinutes: Math.max(0, Number(stayMinutes) || 30),
      memo: "地図プレビューから追加",
      category: "spot",
      visited: false,
    };
    onAddSpotFromMap(targetDayIndex, spot);
    setSpotName("");
    setPickedPoint(null);
    controllerRef.current?.setDraftPin(null);
    onNotify(`「${spot.name}」を Day ${targetDayIndex} に追加しました。`);
  };

  const totalKm = draft.days.reduce(
    (acc, d) => acc + computeDaySummary(d, draft.prepare.baseTransport).totalArterialKm,
    0
  );

  return (
    <div className="stack-lg">
      <section className="card-soft" aria-labelledby="map-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">MAP PREVIEW · OpenFreeMap / OSM</span>
            <h2 id="map-heading" className="section-title">
              ルート＆通過した道の地図プレビュー
            </h2>
          </div>
          <div className="toolbar-row">
            <label className="inline-field">
              <span>表示日</span>
              <select
                value={selectedDay === "all" ? "all" : String(selectedDay)}
                onChange={(e) =>
                  setSelectedDay(
                    e.target.value === "all" ? "all" : Number(e.target.value)
                  )
                }
              >
                <option value="all">すべての日程</option>
                {draft.days.map((d) => (
                  <option key={d.dayIndex} value={d.dayIndex}>
                    Day {d.dayIndex}
                  </option>
                ))}
              </select>
            </label>
            <label className="visited-toggle">
              <input
                type="checkbox"
                checked={showTraveled}
                onChange={(e) => setShowTraveled(e.target.checked)}
              />
              <span>通過した道（実線）を表示</span>
            </label>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => controllerRef.current?.fitToVisibleSpots()}
            >
              全体を表示
            </button>
          </div>
        </div>

        <div className="map-legend">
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
          <span className="legend-chip">
            <span className="legend-line legend-line--traveled" /> 通過済み（約
            {draft.traveledRoute.totalDistanceKm.toFixed(1)}km）
          </span>
          <span className="legend-chip">
            合計目安: 約 {totalKm.toFixed(1)} km（速度非考慮）
          </span>
        </div>

        {mapError && (
          <div className="disclaimer-box" role="status">
            <strong>地図プレビューのお知らせ</strong>
            <p>{mapError}</p>
          </div>
        )}

        <div
          ref={containerRef}
          className="map-canvas-box"
          role="region"
          aria-label="旅ルートのインタラクティブ地図"
        />

        <p className="hint-text">
          地図上の任意の場所をクリックすると座標を取得し、そのままスポットを追加できます。実際の走行経路・一方通行・道幅・駐車可否はカーナビソフト等で確認してください。
        </p>

        {pickedPoint && (
          <form className="map-pick-form" onSubmit={handleAddPicked}>
            <h3>
              📍 選択中の地点（{pickedPoint.lat.toFixed(5)},{" "}
              {pickedPoint.lng.toFixed(5)}）を追加
            </h3>
            <div className="form-grid-3">
              <div className="field">
                <label htmlFor="map-spot-name">スポット名 *</label>
                <input
                  id="map-spot-name"
                  type="text"
                  required
                  value={spotName}
                  onChange={(e) => setSpotName(e.target.value)}
                  placeholder="例: 海の見えるベンチ"
                />
              </div>
              <div className="field">
                <label htmlFor="map-spot-day">追加先の日程</label>
                <select
                  id="map-spot-day"
                  value={targetDayIndex}
                  onChange={(e) => setTargetDayIndex(Number(e.target.value))}
                >
                  {draft.days.map((d) => (
                    <option key={d.dayIndex} value={d.dayIndex}>
                      Day {d.dayIndex}
                    </option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="map-spot-stay">滞在目安（分）</label>
                <input
                  id="map-spot-stay"
                  type="number"
                  min={0}
                  max={600}
                  value={stayMinutes}
                  onChange={(e) => setStayMinutes(e.target.value)}
                />
              </div>
            </div>
            <div className="form-actions">
              <button type="submit" className="btn btn--primary">
                この地点をスポットに追加
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => {
                  setPickedPoint(null);
                  controllerRef.current?.setDraftPin(null);
                }}
              >
                キャンセル
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
