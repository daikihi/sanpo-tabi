import { useEffect, useRef, useState } from "react";
import { computeTripTotalKm } from "../domain/compare";
import {
  addAndActivateTrip,
  deleteTripFromStore,
  switchActiveTrip,
  syncActiveTripIntoList,
} from "../domain/tripFactory";
import {
  commitPrepareDraft,
  isDraftDirty,
  refreshSnapshotTraveledRoute,
} from "../domain/versioning";
import { loadStore, resetStore, saveStore } from "../storage/localStore";
import type {
  SanpoTabiStore,
  Spot,
  TripSnapshot,
  TripWorkspaceEntry,
} from "../domain/types";
import { CardTab } from "./CardTab";
import { CompareTab } from "./CompareTab";
import { MapTab } from "./MapTab";
import { NewTripDialog } from "./NewTripDialog";
import { TimelineTab } from "./TimelineTab";

type ActiveTab = "timeline" | "map" | "compare" | "card";

export interface MapFocusRequest {
  dayIndex: number;
  spotId?: string;
  legFromId?: string;
  legToId?: string;
  nonce: number;
}

const TAB_ITEMS: Array<{ id: ActiveTab; label: string; icon: string }> = [
  { id: "timeline", label: "タイムライン", icon: "🧭" },
  { id: "map", label: "地図プレビュー", icon: "🗺️" },
  { id: "compare", label: "履歴・比較", icon: "🔀" },
  { id: "card", label: "残す・SNS公開", icon: "🎴" },
];

export function App() {
  const [store, setStore] = useState<SanpoTabiStore>(() => loadStore());
  const [activeTab, setActiveTab] = useState<ActiveTab>("timeline");
  const [selectedDayIndex, setSelectedDayIndex] = useState<number>(1);
  const [mapFocus, setMapFocus] = useState<MapFocusRequest | null>(null);
  const [newTripOpen, setNewTripOpen] = useState(false);
  const [notice, setNotice] = useState<string>("");
  const [quickCommitNote, setQuickCommitNote] = useState("");

  const commitDialogRef = useRef<HTMLDialogElement | null>(null);
  const resetDialogRef = useRef<HTMLDialogElement | null>(null);
  const noticeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveStore(store);
  }, [store]);

  useEffect(() => {
    const tabLabel =
      TAB_ITEMS.find((t) => t.id === activeTab)?.label ?? "Sanpo-tabi";
    document.title = `${tabLabel} | Sanpo-tabi`;
  }, [activeTab]);

  const notify = (msg: string) => {
    setNotice(msg);
    if (noticeTimerRef.current !== null) {
      window.clearTimeout(noticeTimerRef.current);
    }
    noticeTimerRef.current = window.setTimeout(() => {
      setNotice("");
    }, 4500);
  };

  const updateStore = (updater: (prev: SanpoTabiStore) => SanpoTabiStore) => {
    setStore((prev) => updater(prev));
  };

  const updateDraft = (updater: (prev: TripSnapshot) => TripSnapshot) => {
    setStore((prev) => ({
      ...prev,
      draft: refreshSnapshotTraveledRoute(updater(prev.draft)),
    }));
  };

  const handleCommit = (note: string) => {
    setStore((prev) => {
      const next = commitPrepareDraft(prev, note);
      const latestTag = next.commits[next.commits.length - 1]?.tag ?? "v1";
      notify(`今の内容を「${latestTag}」として保存しました。`);
      return next;
    });
  };

  const openCommitDialog = () => {
    setQuickCommitNote("");
    commitDialogRef.current?.showModal();
  };

  const handleConfirmQuickCommit = () => {
    handleCommit(quickCommitNote);
    commitDialogRef.current?.close();
  };

  const handleConfirmReset = () => {
    const fresh = resetStore();
    setStore(fresh);
    setSelectedDayIndex(1);
    resetDialogRef.current?.close();
    notify("サンプル旅データ（湘南・葉山2日旅）へ初期化しました。");
  };

  const handleAddSpotFromMap = (dayIndex: number, spot: Spot) => {
    updateDraft((prev) => ({
      ...prev,
      days: prev.days.map((d) => {
        if (d.dayIndex !== dayIndex) return d;
        const insertAt = Math.max(1, d.spots.length - 1);
        const nextSpots = [...d.spots];
        nextSpots.splice(insertAt, 0, spot);
        return { ...d, spots: nextSpots };
      }),
    }));
  };

  const handleOpenInMap = (req: Omit<MapFocusRequest, "nonce">) => {
    setMapFocus({ ...req, nonce: Date.now() });
    setActiveTab("map");
  };

  const handleCreateNewTrip = (entry: TripWorkspaceEntry) => {
    setStore((prev) => addAndActivateTrip(prev, entry));
    setSelectedDayIndex(1);
    setActiveTab("timeline");
    notify(
      `新しい旅「${entry.draft.title}」を作成しました。スポット追加や地図クリックで立ち寄り先を増やせます！`
    );
  };

  const handleSwitchTrip = (tripId: string) => {
    setStore((prev) => switchActiveTrip(prev, tripId));
    setSelectedDayIndex(1);
    const target = store.trips.find((t) => t.id === tripId);
    if (target) {
      notify(`旅「${target.draft.title}」に切り替えました。`);
    }
  };

  const handleDeleteCurrentTrip = () => {
    if (store.trips.length <= 1) return;
    const removedTitle = store.draft.title;
    setStore((prev) => deleteTripFromStore(prev, prev.activeTripId));
    setSelectedDayIndex(1);
    notify(`旅「${removedTitle}」を削除しました。`);
  };

  const syncedTrips = syncActiveTripIntoList(store).trips;
  const dirty = isDraftDirty(store);
  const latestVersionTag =
    store.commits[store.commits.length - 1]?.tag ?? "まだなし";
  const nextVersionNumber = store.commits.length + 1;
  const totalKm = computeTripTotalKm(store.draft);

  return (
    <div className="app-shell">
      <a href="#main-content" className="skip-link visually-hidden">
        メインコンテンツへ移動
      </a>

      <header className="app-header">
        <div className="day-ribbon" aria-hidden="true" />
        <div className="app-header__top">
          <div>
            <h1 className="app-title">Sanpo-tabi</h1>
            <p className="app-subtitle">
              時間の連なりとしての旅をゆるく編み、振り返りと旅カードへつなぐ（FE完結）
            </p>
          </div>
          <div className="header-actions">
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => setNewTripOpen(true)}
            >
              ＋ 新しい旅をつくる
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={openCommitDialog}
            >
              このバージョンで保存（v{nextVersionNumber}）
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => resetDialogRef.current?.showModal()}
            >
              サンプル初期化
            </button>
          </div>
        </div>

        {/* Trip Switcher Bar */}
        <div className="trip-switcher-bar">
          <div className="trip-switcher-bar__row">
            <label
              className="trip-switcher-field"
              htmlFor="trip-switcher-select"
            >
              <span>旅を切り替え（全{syncedTrips.length}件）</span>
              <select
                id="trip-switcher-select"
                value={store.activeTripId}
                onChange={(e) => handleSwitchTrip(e.target.value)}
              >
                {syncedTrips.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.draft.title}（{t.draft.days.length}日間
                    {t.commits.length > 0
                      ? ` · v${t.commits[t.commits.length - 1].version}保存済`
                      : " · 新規下書き"}
                    ）
                  </option>
                ))}
              </select>
            </label>
            {syncedTrips.length > 1 && (
              <button
                type="button"
                className="btn-icon-danger"
                onClick={handleDeleteCurrentTrip}
              >
                この旅を削除
              </button>
            )}
          </div>
          <p className="trip-switcher-note">
            🔒「＋ 新しい旅をつくる」を押しても、いま開いている旅は消えずにそのまま残ります（ここからいつでも切り替えできます）。
          </p>
        </div>

        <div className="header-status-strip">
          <span
            className={`status-badge ${
              dirty ? "status-badge--dirty" : "status-badge--clean"
            }`}
          >
            {dirty ? "下書き編集中（まだ保存していません）" : "保存済みと同じ内容"}
          </span>
          <span className="pill pill--soft">保存済み: {latestVersionTag}</span>
          <span className="pill pill--soft">
            {store.draft.days.length}日間 · 合計目安 {totalKm.toFixed(1)} km（速度非考慮）
          </span>
          <span className="pill pill--soft">
            通過記録: {store.draft.traveledRoute.points.length}箇所
          </span>
        </div>

        <nav className="main-nav" aria-label="メイン機能">
          {TAB_ITEMS.map((tab) => {
            const isCurrent = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                aria-current={isCurrent ? "page" : undefined}
                className={`nav-tab ${isCurrent ? "is-active" : ""}`}
                onClick={() => setActiveTab(tab.id)}
              >
                <span aria-hidden="true">{tab.icon}</span>{" "}
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      <div className="toast-slot" role="status" aria-live="polite">
        {notice && <div className="toast-pill">{notice}</div>}
      </div>

      <main id="main-content" tabIndex={-1} className="app-main">
        {activeTab === "timeline" && (
          <TimelineTab
            draft={store.draft}
            selectedDayIndex={selectedDayIndex}
            onSelectDay={setSelectedDayIndex}
            onUpdateDraft={updateDraft}
            onOpenInMap={handleOpenInMap}
            onNotify={notify}
          />
        )}
        {activeTab === "map" && (
          <MapTab
            draft={store.draft}
            focusRequest={mapFocus}
            onAddSpotFromMap={handleAddSpotFromMap}
            onNotify={notify}
          />
        )}
        {activeTab === "compare" && (
          <CompareTab
            store={store}
            onCommitDraft={handleCommit}
            onUpdateStore={updateStore}
            onNotify={notify}
          />
        )}
        {activeTab === "card" && (
          <CardTab
            store={store}
            onUpdateStore={updateStore}
            onNotify={notify}
          />
        )}
      </main>

      <footer className="app-footer">
        <p>
          完全フロントエンド完結（ブラウザ <code>localStorage</code> 保存 /
          外部サーバ送信なし） · 移動計算は距離ベースのみ（速度非考慮） ·
          車利用時の実道路確認はカーナビソフト等をご利用ください。
        </p>
      </footer>

      {/* Native Modal Dialog: Create a Brand New Trip */}
      <NewTripDialog
        open={newTripOpen}
        currentTripTitle={store.draft.title}
        onClose={() => setNewTripOpen(false)}
        onCreateTrip={handleCreateNewTrip}
      />

      {/* Native Modal Dialog: Save as new version vN */}
      <dialog
        ref={commitDialogRef}
        className="native-dialog"
        aria-labelledby="commit-dialog-title"
        onClose={(e) => {
          e.currentTarget.returnValue = "";
        }}
      >
        <h1 id="commit-dialog-title" className="dialog-title">
          このバージョン（v{nextVersionNumber}）で保存する
        </h1>
        <p className="helper-text">
          現在のルート順・滞在時間・移動手段・列車メモ・通過した道の記録を、新しいバージョン（v{nextVersionNumber}）として残します。後から前のバージョンと「予定と実際のズレ」を比べられます。
        </p>
        <form
          method="dialog"
          onSubmit={(e) => {
            e.preventDefault();
            handleConfirmQuickCommit();
          }}
        >
          <div className="field">
            <label htmlFor="quick-commit-note">このバージョンのメモ</label>
            <input
              id="quick-commit-note"
              type="text"
              autoFocus
              placeholder={`例: 実際に歩いた寄り道ルート（v${nextVersionNumber}）`}
              value={quickCommitNote}
              onChange={(e) => setQuickCommitNote(e.target.value)}
            />
          </div>
          <div className="dialog-actions">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={() => commitDialogRef.current?.close("cancel")}
            >
              キャンセル
            </button>
            <button type="submit" className="btn btn--primary">
              このバージョンで保存
            </button>
          </div>
        </form>
      </dialog>

      {/* Native Modal Dialog: Safe Reset Confirmation */}
      <dialog
        ref={resetDialogRef}
        className="native-dialog"
        aria-labelledby="reset-dialog-title"
        onClose={(e) => {
          e.currentTarget.returnValue = "";
        }}
      >
        <h1 id="reset-dialog-title" className="dialog-title">
          サンプルデータへ初期化しますか？
        </h1>
        <p className="helper-text">
          現在のブラウザに保存された下書きとバージョン履歴が初期サンプル（湘南・葉山2日旅）へ戻ります。残したい場合は先に「履歴・比較」または「残す・SNS公開」タブから自分のスケジュールとして保存してください。
        </p>
        <div className="dialog-actions">
          <button
            type="button"
            autoFocus
            className="btn btn--secondary"
            onClick={() => resetDialogRef.current?.close("cancel")}
          >
            キャンセル
          </button>
          <button
            type="button"
            className="btn btn--danger"
            onClick={handleConfirmReset}
          >
            初期化する
          </button>
        </div>
      </dialog>
    </div>
  );
}
