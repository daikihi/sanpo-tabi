import { useMemo, useState, type ChangeEvent, type FormEvent } from "react";
import { compareSnapshots, type CompareMode } from "../domain/compare";
import { createSampleAlternativeBundle } from "../domain/sampleTrips";
import {
  cloneSnapshot,
  detectDriftBadges,
  mergeVectorClocks,
  refreshSnapshotTraveledRoute,
} from "../domain/versioning";
import {
  buildExportBundle,
  parseImportedBundle,
  restoreStoreFromBundle,
} from "../storage/localStore";
import type {
  DriftBadge,
  SanpoTabiStore,
  TripSnapshot,
} from "../domain/types";

interface CompareTabProps {
  store: SanpoTabiStore;
  onCommitDraft: (note: string) => void;
  onUpdateStore: (updater: (prev: SanpoTabiStore) => SanpoTabiStore) => void;
  onNotify: (message: string) => void;
}

export function CompareTab({
  store,
  onCommitDraft,
  onUpdateStore,
  onNotify,
}: CompareTabProps) {
  const [commitNote, setCommitNote] = useState("");
  const [baseVersionTag, setBaseVersionTag] = useState<string>(
    store.commits[0]?.tag ?? "prepare"
  );
  const [targetVersionTag, setTargetVersionTag] = useState<string>("prepare");
  const [manualBadgeText, setManualBadgeText] = useState("");
  const [compareMode, setCompareMode] = useState<CompareMode>("diff");
  const [importError, setImportError] = useState<string | null>(null);

  const versionOptions = useMemo(
    () => [
      ...store.commits.map((c) => ({
        tag: c.tag,
        label: `${c.tag}（${c.note}）`,
        snapshot: c.snapshot,
      })),
      {
        tag: "prepare",
        label: "下書き（いま編集中の内容）",
        snapshot: store.draft,
      },
    ],
    [store.commits, store.draft]
  );

  const resolveSnapshot = (tag: string): TripSnapshot =>
    versionOptions.find((v) => v.tag === tag)?.snapshot ?? store.draft;

  const baseSnapshot = resolveSnapshot(baseVersionTag);
  const targetSnapshot = resolveSnapshot(targetVersionTag);

  const autoDriftBadges = useMemo(
    () => detectDriftBadges(baseSnapshot, targetSnapshot),
    [baseSnapshot, targetSnapshot]
  );

  const targetCommit = store.commits.find((c) => c.tag === targetVersionTag);
  const latestCommit = store.commits[store.commits.length - 1];
  const badgeOwnerCommit = targetCommit ?? latestCommit;
  const manualBadges: DriftBadge[] = badgeOwnerCommit?.manualDriftBadges ?? [];

  const comparison = useMemo(() => {
    if (!store.importedProposal) return null;
    return compareSnapshots(store.draft, store.importedProposal.snapshot);
  }, [store.draft, store.importedProposal]);

  const handleCommitSubmit = (e: FormEvent) => {
    e.preventDefault();
    onCommitDraft(commitNote);
    setCommitNote("");
  };

  const handleAddManualBadge = (e: FormEvent) => {
    e.preventDefault();
    const label = manualBadgeText.trim();
    if (!label) return;
    if (!badgeOwnerCommit) {
      onNotify("先に1回バージョン保存（v1）してから手動バッジを追加してください。");
      return;
    }
    const newBadge: DriftBadge = {
      id: `manual-${Date.now()}`,
      kind: "custom",
      label,
      source: "manual",
    };
    onUpdateStore((prev) => ({
      ...prev,
      commits: prev.commits.map((c) =>
        c.tag === badgeOwnerCommit.tag
          ? { ...c, manualDriftBadges: [...c.manualDriftBadges, newBadge] }
          : c
      ),
    }));
    setManualBadgeText("");
    onNotify(`「ズレ」ひとことバッジを ${badgeOwnerCommit.tag} に追加しました。`);
  };

  const handleRemoveManualBadge = (commitTag: string, badgeId: string) => {
    onUpdateStore((prev) => ({
      ...prev,
      commits: prev.commits.map((c) =>
        c.tag === commitTag
          ? {
              ...c,
              manualDriftBadges: c.manualDriftBadges.filter(
                (b) => b.id !== badgeId
              ),
            }
          : c
      ),
    }));
  };

  const handleExportJson = () => {
    const activeTag =
      store.commits[store.commits.length - 1]?.tag ?? "prepare";
    const bundle = buildExportBundle(store, activeTag, store.draft);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `sanpo-tabi-${activeTag}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify("私のスケジュール（バックアップ JSON）を手元に保存しました。");
  };

  const handleImportFile = async (
    e: ChangeEvent<HTMLInputElement>,
    mode: "compare" | "restore"
  ) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setImportError(null);
    const text = await file.text();
    const res = parseImportedBundle(text);
    if (!res.ok) {
      setImportError(res.error);
      return;
    }

    if (mode === "restore" && res.fullBundle) {
      onUpdateStore((prev) => restoreStoreFromBundle(prev, res.fullBundle!));
      onNotify(`JSON「${res.proposal.label}」から旅データをリストアしました。`);
      return;
    }

    onUpdateStore((prev) => ({
      ...prev,
      importedProposal: res.proposal,
      vectorClock: mergeVectorClocks(prev.vectorClock, res.proposal.vectorClock),
    }));
    onNotify(
      `比較用データ「${res.proposal.label}」を取り込みました（Sum / Diff / 併記で確認可能）。`
    );
  };

  const handleLoadSampleProposal = () => {
    setImportError(null);
    const sampleBundle = createSampleAlternativeBundle();
    onUpdateStore((prev) => ({
      ...prev,
      importedProposal: {
        label: sampleBundle.label,
        clientId: sampleBundle.clientId,
        importedAt: new Date().toISOString(),
        snapshot: sampleBundle.snapshot,
        vectorClock: sampleBundle.vectorClock,
      },
      vectorClock: mergeVectorClocks(prev.vectorClock, sampleBundle.vectorClock),
    }));
    onNotify("同行者案（サンプルJSON）を取り込みました。Sum / Diff / 併記で比較できます。");
  };

  const handleRestoreCommit = (tag: string) => {
    const found = store.commits.find((c) => c.tag === tag);
    if (!found) return;
    onUpdateStore((prev) => ({
      ...prev,
      draft: refreshSnapshotTraveledRoute(cloneSnapshot(found.snapshot)),
    }));
    onNotify(`${tag} の内容を下書きへ読み込みました。`);
  };

  const nextVersionNumber =
    (store.commits[store.commits.length - 1]?.version ?? 0) + 1;

  return (
    <div className="stack-lg">
      {/* Versioning: Save version v1 / v2 & Drift Badges */}
      <section className="card-soft" aria-labelledby="version-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">バージョン履歴 · 下書き → v1 / v2</span>
            <h2 id="version-heading" className="section-title">
              このバージョンで保存 ＆ 予定と実際の「ズレ」ひとことバッジ
            </h2>
          </div>
          <span className="pill pill--soft">
            順番を変えただけでは自動で v{nextVersionNumber} にしません
          </span>
        </div>

        <form className="inline-add-form" onSubmit={handleCommitSubmit}>
          <label htmlFor="commit-note-input" className="visually-hidden">
            このバージョンのメモ
          </label>
          <input
            id="commit-note-input"
            type="text"
            value={commitNote}
            onChange={(e) => setCommitNote(e.target.value)}
            placeholder={`例: 実際に歩いた寄り道ルート（v${nextVersionNumber}）`}
          />
          <button type="submit" className="btn btn--primary">
            ✓ このバージョンで保存（v{nextVersionNumber}）
          </button>
        </form>

        <h3 className="subhead-gap">保存したバージョンの履歴</h3>
        <ul className="commit-list" role="list">
          {store.commits.map((c) => (
            <li key={c.tag} className="commit-row">
              <div>
                <strong>{c.tag}</strong> · {c.note}
                <div className="commit-meta">
                  {new Date(c.committedAt).toLocaleString("ja-JP")} · 通過記録{" "}
                  {c.snapshot.traveledRoute.points.length}箇所（約
                  {c.snapshot.traveledRoute.totalDistanceKm.toFixed(1)}km）
                </div>
              </div>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() => handleRestoreCommit(c.tag)}
              >
                このバージョンを下書きへ戻す
              </button>
            </li>
          ))}
        </ul>

        <hr className="divider-soft" />

        <h3 className="subhead-gap">
          予定（v1）と実際（v2 / 下書き）の「ズレ」ひとことバッジ
        </h3>
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="drift-base-select">基準（予定側）</label>
            <select
              id="drift-base-select"
              value={baseVersionTag}
              onChange={(e) => setBaseVersionTag(e.target.value)}
            >
              {versionOptions.map((v) => (
                <option key={v.tag} value={v.tag}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="drift-target-select">比較対象（実際・変更後）</label>
            <select
              id="drift-target-select"
              value={targetVersionTag}
              onChange={(e) => setTargetVersionTag(e.target.value)}
            >
              {versionOptions.map((v) => (
                <option key={v.tag} value={v.tag}>
                  {v.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="drift-box">
          <h3>自動検出されたズレ（{autoDriftBadges.length}件）</h3>
          {autoDriftBadges.length === 0 ? (
            <p className="hint-text">
              2つのバージョンの間に大きな差分はありません。タイムラインで寄り道追加や滞在時間・順番変更をすると自動で検出されます。
            </p>
          ) : (
            <ul className="badge-list" role="list">
              {autoDriftBadges.map((b) => (
                <li key={b.id} className={`drift-pill drift-pill--${b.kind}`}>
                  <span>{b.label}</span>
                  {b.detail && <small>{b.detail}</small>}
                </li>
              ))}
            </ul>
          )}

          <h3 className="subhead-gap">
            手動の「ズレ」ひとことバッジ（{manualBadges.length}件）
          </h3>
          {manualBadges.length > 0 && (
            <ul className="badge-list" role="list">
              {manualBadges.map((b) => (
                <li key={b.id} className="drift-pill drift-pill--custom">
                  <span>{b.label}</span>
                  {badgeOwnerCommit && (
                    <button
                      type="button"
                      className="chip-remove-btn"
                      aria-label={`${b.label}を削除`}
                      onClick={() =>
                        handleRemoveManualBadge(badgeOwnerCommit.tag, b.id)
                      }
                    >
                      ×
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          <form className="inline-add-form" onSubmit={handleAddManualBadge}>
            <label htmlFor="manual-drift-input" className="visually-hidden">
              手動ひとことバッジを追加
            </label>
            <input
              id="manual-drift-input"
              type="text"
              value={manualBadgeText}
              onChange={(e) => setManualBadgeText(e.target.value)}
              placeholder="例: 夕焼けがきれいすぎて海辺で30分延長"
            />
            <button type="submit" className="btn btn--secondary">
              ＋ ひとことバッジを追加
            </button>
          </form>
        </div>
      </section>

      {/* Final Traveled Route Summary */}
      <section className="card-soft" aria-labelledby="traveled-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">TRAVELED ROUTE · 最終的に通った道</span>
            <h2 id="traveled-heading" className="section-title">
              確定・通過済みルート保持
            </h2>
          </div>
          <span className="pill pill--soft">
            通過 {store.draft.traveledRoute.points.length}箇所 · 約{" "}
            {store.draft.traveledRoute.totalDistanceKm.toFixed(1)} km
          </span>
        </div>
        {store.draft.traveledRoute.points.length === 0 ? (
          <p className="hint-text">
            タイムラインの各スポットで「通過済み」にチェックすると、最終的に通った道としてスナップショットおよび JSON に保存されます。
          </p>
        ) : (
          <p className="traveled-chain">
            {store.draft.traveledRoute.points
              .map((p) => `Day${p.dayIndex} ${p.name}`)
              .join(" → ")}
          </p>
        )}
      </section>

      {/* Multi-proposal Compare (Sum / Diff / 併記) & Local JSON + VectorClock */}
      <section className="card-soft" aria-labelledby="compare-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">
              スケジュール保存・復元 ＆ 複数案の比較（Sum / Diff / 併記）
            </span>
            <h2 id="compare-heading" className="section-title">
              私のスケジュールとして残す ＆ 同行者案と比べる
            </h2>
          </div>
          <span className="pill pill--soft">
            端末ID: {store.clientId.slice(0, 8)}…
          </span>
        </div>

        <div className="toolbar-row">
          <button
            type="button"
            className="btn btn--primary"
            onClick={handleExportJson}
          >
            📒 私のスケジュールとして手元に保存（JSON）
          </button>

          <label className="btn btn--secondary file-input-label">
            ⬆ 別スケジュールを読み込んで比べる
            <input
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={(e) => void handleImportFile(e, "compare")}
            />
          </label>

          <label className="btn btn--ghost file-input-label">
            ♻ 保存したスケジュールから復元する
            <input
              type="file"
              accept="application/json,.json"
              className="visually-hidden"
              onChange={(e) => void handleImportFile(e, "restore")}
            />
          </label>

          <button
            type="button"
            className="btn btn--ghost"
            onClick={handleLoadSampleProposal}
          >
            ✨ 同行者案サンプルを読み込んで比べる
          </button>
        </div>

        {importError && (
          <p className="error-text" role="alert">
            {importError}
          </p>
        )}

        {store.importedProposal && comparison && (
          <div className="proposal-panel">
            <div className="proposal-header">
              <div>
                <strong>取り込み案: {store.importedProposal.label}</strong>
                <div className="commit-meta">
                  共通 {comparison.commonSpotCount}箇所 · 自案のみ{" "}
                  {comparison.currentOnlyCount}箇所 · 取り込み案のみ{" "}
                  {comparison.proposalOnlyCount}箇所
                </div>
              </div>
              <button
                type="button"
                className="btn btn--ghost"
                onClick={() =>
                  onUpdateStore((prev) => ({ ...prev, importedProposal: null }))
                }
              >
                比較を閉じる
              </button>
            </div>

            <fieldset className="mode-fieldset">
              <legend className="visually-hidden">比較表示モード</legend>
              {(
                [
                  { id: "sum", label: "Sum（合算・スポット統合）" },
                  { id: "diff", label: "Diff（差分・ズレ抽出）" },
                  { id: "side_by_side", label: "併記（2案を横並び比較）" },
                ] as const
              ).map((opt) => (
                <label
                  key={opt.id}
                  className={`mode-radio ${
                    compareMode === opt.id ? "is-checked" : ""
                  }`}
                >
                  <input
                    type="radio"
                    name="compare-mode"
                    value={opt.id}
                    checked={compareMode === opt.id}
                    onChange={() => setCompareMode(opt.id)}
                    className="visually-hidden"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </fieldset>

            {compareMode === "sum" && (
              <div className="stack-md">
                <p className="hint-text">
                  両案のユニークスポットを日ごとに合算表示しています（自案{" "}
                  {comparison.currentTotalKm.toFixed(1)}km ＋ 取り込み案{" "}
                  {comparison.proposalTotalKm.toFixed(1)}km ＝ 合算参考{" "}
                  {comparison.sumTotalKm.toFixed(1)}km）。
                </p>
                {comparison.sumDays.map((day) => (
                  <div key={day.dayIndex} className="compare-day-card">
                    <h4>
                      Day {day.dayIndex}（合算 {day.combinedSpots.length}箇所 ·
                      参考距離 {day.combinedEstimateKm.toFixed(1)}km）
                    </h4>
                    <ul className="badge-list" role="list">
                      {day.combinedSpots.map(({ spot, origin }) => (
                        <li
                          key={`${origin}-${spot.id}`}
                          className={`origin-chip origin-chip--${origin}`}
                        >
                          <span>{spot.name}</span>
                          <small>
                            {origin === "both"
                              ? "共通"
                              : origin === "current_only"
                                ? "自案のみ"
                                : "取り込み案のみ"}
                          </small>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}

            {compareMode === "diff" && (
              <div className="stack-md">
                <p className="hint-text">
                  自案（prepare）と取り込み案の差分（追加・削除・滞在時間・順番・移動手段の違い）を抽出しています。
                </p>
                {comparison.driftBadges.length === 0 ? (
                  <p className="hint-text">差分は検出されませんでした。</p>
                ) : (
                  <ul className="badge-list" role="list">
                    {comparison.driftBadges.map((b) => (
                      <li
                        key={b.id}
                        className={`drift-pill drift-pill--${b.kind}`}
                      >
                        <span>{b.label}</span>
                        {b.detail && <small>{b.detail}</small>}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            {compareMode === "side_by_side" && (
              <div className="stack-md">
                {comparison.sideBySideDays.map((day) => (
                  <div key={day.dayIndex} className="side-by-side-grid">
                    <div className="compare-day-card">
                      <h4>
                        自案 · Day {day.dayIndex}（約 {day.currentKm.toFixed(1)}
                        km）
                      </h4>
                      <ol className="compact-ol">
                        {day.currentSpots.map((s) => (
                          <li key={s.id}>
                            {s.name}（{s.stayMinutes}分）
                          </li>
                        ))}
                      </ol>
                    </div>
                    <div className="compare-day-card">
                      <h4>
                        取り込み案 · Day {day.dayIndex}（約{" "}
                        {day.proposalKm.toFixed(1)}km）
                      </h4>
                      <ol className="compact-ol">
                        {day.proposalSpots.map((s) => (
                          <li key={s.id}>
                            {s.name}（{s.stayMinutes}分）
                          </li>
                        ))}
                      </ol>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* VectorClock Inspector */}
        <details className="vc-details">
          <summary>
            VectorClock 状態を確認（固定UUIDキー:{" "}
            {Object.keys(store.vectorClock).length}ノード）
          </summary>
          <div className="vc-table-wrap">
            <table className="vc-table">
              <caption>
                ブラウザ固定UUIDをキーに (counter, timestamp, blockHash, json
                block) を保持
              </caption>
              <thead>
                <tr>
                  <th scope="col">Client UUID</th>
                  <th scope="col">Counter</th>
                  <th scope="col">Timestamp</th>
                  <th scope="col">Block Hash</th>
                  <th scope="col">Title</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(store.vectorClock).map(([uuid, entry]) => (
                  <tr key={uuid}>
                    <td>
                      <code>{uuid}</code>
                    </td>
                    <td>{entry.counter}</td>
                    <td>{new Date(entry.timestamp).toLocaleString("ja-JP")}</td>
                    <td>
                      <code>{entry.blockHash}</code>
                    </td>
                    <td>{entry.block.title}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>
    </div>
  );
}
