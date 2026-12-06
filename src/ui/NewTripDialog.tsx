import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  AREA_PRESETS,
  searchPlaceByName,
  type PlaceSearchResult,
} from "../domain/geocoding";
import { createBlankTripEntry } from "../domain/tripFactory";
import {
  TRANSPORT_LIST,
  type GeoPoint,
  type TransportMode,
  type TripWorkspaceEntry,
} from "../domain/types";

interface NewTripDialogProps {
  open: boolean;
  currentTripTitle: string;
  onClose: () => void;
  onCreateTrip: (entry: TripWorkspaceEntry) => void;
}

export function NewTripDialog({
  open,
  currentTripTitle,
  onClose,
  onCreateTrip,
}: NewTripDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [dayCount, setDayCount] = useState(2);
  const [selectedPresetId, setSelectedPresetId] = useState("kyoto");
  const [startName, setStartName] = useState("京都駅");
  const [goalName, setGoalName] = useState("京都駅");
  const [baseLocation, setBaseLocation] = useState<GeoPoint>(
    AREA_PRESETS[1].location
  );
  const [baseTransport, setBaseTransport] = useState<TransportMode>("transit");
  const [rentalCarMemo, setRentalCarMemo] = useState("");

  // Optional place search for custom area/station
  const [areaQuery, setAreaQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<PlaceSearchResult[]>([]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const handleSelectPreset = (presetId: string) => {
    const preset = AREA_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setSelectedPresetId(preset.id);
    setStartName(preset.defaultStartName);
    setGoalName(preset.defaultGoalName);
    setBaseLocation(preset.location);
    setSearchResults([]);
    setSearchError(null);
  };

  const handleSearchArea = async () => {
    if (!areaQuery.trim()) return;
    setSearching(true);
    setSearchError(null);
    const res = await searchPlaceByName(areaQuery);
    setSearching(false);
    if (!res.ok) {
      setSearchError(res.error);
      setSearchResults([]);
      return;
    }
    setSearchResults(res.results);
    if (res.results.length === 0) {
      setSearchError("候補が見つかりませんでした。別の駅名や地名でお試しください。");
    }
  };

  const handlePickSearchResult = (item: PlaceSearchResult) => {
    setSelectedPresetId("custom");
    setStartName(item.name);
    setGoalName(item.name);
    setBaseLocation(item.location);
    setSearchResults([]);
    setSearchError(null);
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const entry = createBlankTripEntry({
      title: title.trim() || `${startName || "新しい"} の旅`,
      subtitle: subtitle.trim() || undefined,
      dayCount,
      startName,
      goalName,
      baseLocation,
      baseTransport,
      rentalCarMemo: baseTransport === "rental_car" ? rentalCarMemo : "",
    });
    onCreateTrip(entry);
    setTitle("");
    setSubtitle("");
    setAreaQuery("");
    setSearchResults([]);
    onClose();
  };

  return (
    <dialog
      ref={dialogRef}
      className="native-dialog native-dialog--wide"
      aria-labelledby="new-trip-dialog-title"
      onClose={(e) => {
        e.currentTarget.returnValue = "";
        onClose();
      }}
    >
      <h1 id="new-trip-dialog-title" className="dialog-title">
        ✨ 新しい旅をはじめる
      </h1>
      <div className="safe-keep-banner" role="note">
        <strong>🔒 いまの旅は消えません</strong>
        <p>
          新しく作っても、いま開いている「{currentTripTitle}」はそのままブラウザ内に残ります。ヘッダーの「旅を切り替え」からいつでも戻れます。
        </p>
      </div>
      <p className="helper-text">
        まずはざっくりタイトル・日数・出発エリアを決めて、タイムラインや地図から立ち寄り先を足していきましょう。
      </p>

      <form className="stack-md" onSubmit={handleSubmit}>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="new-trip-title">旅のタイトル *</label>
            <input
              id="new-trip-title"
              type="text"
              required
              autoFocus
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="例: 京都・鴨川と珈琲の2日旅"
            />
          </div>
          <div className="field">
            <label htmlFor="new-trip-days">旅の日数</label>
            <select
              id="new-trip-days"
              value={dayCount}
              onChange={(e) => setDayCount(Number(e.target.value))}
            >
              {[1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n}日間（Index + {n}日 = 基本{n + 1}枚カード）
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="field">
          <label htmlFor="new-trip-subtitle">サブタイトル（任意）</label>
          <input
            id="new-trip-subtitle"
            type="text"
            value={subtitle}
            onChange={(e) => setSubtitle(e.target.value)}
            placeholder="例: 新幹線とレンタサイクルでゆるく巡る"
          />
        </div>

        {/* Area Presets & Search */}
        <div className="new-trip-area-box">
          <span className="field-label-like">出発エリア・拠点を選ぶ</span>
          <div className="area-preset-chips" role="group" aria-label="主要エリアから選ぶ">
            {AREA_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`suggestion-chip ${
                  selectedPresetId === p.id ? "is-selected" : ""
                }`}
                onClick={() => handleSelectPreset(p.id)}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="inline-add-form" style={{ marginTop: 8 }}>
            <label htmlFor="new-trip-area-search" className="visually-hidden">
              駅名・地名で検索
            </label>
            <input
              id="new-trip-area-search"
              type="text"
              value={areaQuery}
              onChange={(e) => setAreaQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  void handleSearchArea();
                }
              }}
              placeholder="他の駅名・地名で検索（例: 松本駅、道後温泉、函館駅）"
            />
            <button
              type="button"
              className="btn btn--secondary"
              disabled={searching}
              onClick={() => void handleSearchArea()}
            >
              {searching ? "検索中..." : "🔍 場所を検索"}
            </button>
          </div>

          {searchError && <p className="hint-text">{searchError}</p>}

          {searchResults.length > 0 && (
            <ul className="place-search-results" role="list">
              {searchResults.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className="place-result-btn"
                    onClick={() => handlePickSearchResult(item)}
                  >
                    <strong>{item.name}</strong>
                    <small>{item.displayName}</small>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="form-grid-2" style={{ marginTop: 10 }}>
            <div className="field">
              <label htmlFor="new-trip-start">出発拠点（Start）</label>
              <input
                id="new-trip-start"
                type="text"
                value={startName}
                onChange={(e) => setStartName(e.target.value)}
                placeholder="例: 京都駅（自宅ではなく駅や空港がおすすめ）"
              />
            </div>
            <div className="field">
              <label htmlFor="new-trip-goal">帰着拠点（Goal）</label>
              <input
                id="new-trip-goal"
                type="text"
                value={goalName}
                onChange={(e) => setGoalName(e.target.value)}
                placeholder="例: 京都駅"
              />
            </div>
          </div>
          <p className="hint-text">
            設定中の基準位置: {baseLocation.lat.toFixed(4)},{" "}
            {baseLocation.lng.toFixed(4)}（後から地図やタイムラインで自由に変えられます）
          </p>
        </div>

        {/* Base Transport */}
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="new-trip-transport">基本の移動手段</label>
            <select
              id="new-trip-transport"
              value={baseTransport}
              onChange={(e) => setBaseTransport(e.target.value as TransportMode)}
            >
              {TRANSPORT_LIST.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.icon} {t.label}
                </option>
              ))}
            </select>
          </div>

          {baseTransport === "rental_car" && (
            <div className="field">
              <label htmlFor="new-trip-rental-memo">レンタカーメモ（任意）</label>
              <input
                id="new-trip-rental-memo"
                type="text"
                value={rentalCarMemo}
                onChange={(e) => setRentalCarMemo(e.target.value)}
                placeholder="例: 駅前営業所 10:00〜翌日18:00"
              />
            </div>
          )}
        </div>

        <div className="dialog-actions">
          <button type="button" className="btn btn--ghost" onClick={onClose}>
            キャンセル
          </button>
          <button type="submit" className="btn btn--primary">
            ✨ この内容で新しい旅をはじめる
          </button>
        </div>
      </form>
    </dialog>
  );
}
