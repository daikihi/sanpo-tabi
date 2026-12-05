import { useEffect, useMemo, useRef, useState } from "react";
import { downloadSlideAsPng, renderSlideToCanvas } from "../canvas/cardRenderer";
import { buildCardDeck, buildShareCaption } from "../domain/cardDeck";
import {
  CARD_FONT_LIST,
  CARD_THEME_LIST,
  MOOD_COPY_SUGGESTIONS,
} from "../domain/cardThemes";
import { detectDriftBadges } from "../domain/versioning";
import { buildExportBundle } from "../storage/localStore";
import type {
  CardAspectRatio,
  CardFontId,
  CardSettings,
  CardThemeId,
  SanpoTabiStore,
} from "../domain/types";

interface CardTabProps {
  store: SanpoTabiStore;
  onUpdateStore: (updater: (prev: SanpoTabiStore) => SanpoTabiStore) => void;
  onNotify: (message: string) => void;
}

export function CardTab({ store, onUpdateStore, onNotify }: CardTabProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [activeSlideIdx, setActiveSlideIdx] = useState(0);

  const settings = store.cardSettings;

  const updateSettings = (patch: Partial<CardSettings>) => {
    onUpdateStore((prev) => ({
      ...prev,
      cardSettings: { ...prev.cardSettings, ...patch },
    }));
  };

  const selectedCommit =
    settings.targetVersion === "prepare"
      ? undefined
      : store.commits.find((c) => c.tag === settings.targetVersion);

  const baseSnapshot = selectedCommit ? selectedCommit.snapshot : store.draft;
  const versionTag = selectedCommit ? selectedCommit.tag : "draft";
  const versionDisplayLabel = selectedCommit ? selectedCommit.tag : "下書き";

  // Allow live editing of moodCopy (reflects immediately on the preview and draft)
  const snapshotForCard = useMemo(
    () => ({
      ...baseSnapshot,
      moodCopy: store.draft.moodCopy,
    }),
    [baseSnapshot, store.draft.moodCopy]
  );

  // Gather drift badges (v1 vs selected snapshot + manual badges)
  const driftBadges = useMemo(() => {
    const v1 = store.commits[0];
    const auto =
      v1 && v1.tag !== versionTag
        ? detectDriftBadges(v1.snapshot, snapshotForCard)
        : [];
    const manual = selectedCommit
      ? selectedCommit.manualDriftBadges
      : store.commits[store.commits.length - 1]?.manualDriftBadges ?? [];
    return [...manual, ...auto];
  }, [store.commits, versionTag, snapshotForCard, selectedCommit]);

  const slides = useMemo(
    () =>
      buildCardDeck({
        snapshot: snapshotForCard,
        versionTag,
        onePageMax: settings.onePageMax,
        driftBadges,
      }),
    [snapshotForCard, versionTag, settings.onePageMax, driftBadges]
  );

  const safeSlideIdx = Math.min(activeSlideIdx, Math.max(0, slides.length - 1));
  const currentSlide = slides[safeSlideIdx];

  const captionText = useMemo(
    () =>
      buildShareCaption({
        snapshot: snapshotForCard,
        versionTag,
        driftBadges,
        slides,
      }),
    [snapshotForCard, versionTag, driftBadges, slides]
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !currentSlide) return;
    renderSlideToCanvas(canvas, {
      slide: currentSlide,
      themeId: settings.themeId,
      fontId: settings.fontId,
      aspectRatio: settings.aspectRatio,
      showVersionBadge: settings.showVersionBadge,
      showDriftBadges: settings.showDriftBadges,
      slideIndex: safeSlideIdx,
      totalSlides: slides.length,
    });
  }, [
    currentSlide,
    settings.themeId,
    settings.fontId,
    settings.aspectRatio,
    settings.showVersionBadge,
    settings.showDriftBadges,
    safeSlideIdx,
    slides.length,
  ]);

  const handleDownloadCurrent = () => {
    if (!currentSlide) return;
    downloadSlideAsPng(
      {
        slide: currentSlide,
        themeId: settings.themeId,
        fontId: settings.fontId,
        aspectRatio: settings.aspectRatio,
        showVersionBadge: settings.showVersionBadge,
        showDriftBadges: settings.showDriftBadges,
        slideIndex: safeSlideIdx,
        totalSlides: slides.length,
      },
      `sanpo-tabi-${versionTag}`
    );
    onNotify(
      `SNS公開用の画像「${currentSlide.pageLabel}」を保存しました。`
    );
  };

  const handleDownloadAll = () => {
    slides.forEach((slide, idx) => {
      window.setTimeout(() => {
        downloadSlideAsPng(
          {
            slide,
            themeId: settings.themeId,
            fontId: settings.fontId,
            aspectRatio: settings.aspectRatio,
            showVersionBadge: settings.showVersionBadge,
            showDriftBadges: settings.showDriftBadges,
            slideIndex: idx,
            totalSlides: slides.length,
          },
          `sanpo-tabi-${versionTag}`
        );
      }, idx * 180);
    });
    onNotify(
      `SNS・記録用の旅カード全 ${slides.length} 枚をまとめて画像保存します。`
    );
  };

  const handleSaveMyScheduleJson = () => {
    const bundle = buildExportBundle(store, versionTag, snapshotForCard);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `my-sanpo-tabi-schedule-${versionTag}-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify("「私のスケジュール」としてバックアップファイルを手元に保存しました。");
  };

  const handlePrintSchedule = () => {
    window.print();
  };

  const handleCopyCaption = async () => {
    try {
      await navigator.clipboard.writeText(captionText);
      onNotify("SNS / note 用の投稿文をコピーしました。");
    } catch {
      onNotify(
        "クリップボードへのコピーに失敗しました。下のテキスト欄から手動コピーしてください。"
      );
    }
  };

  const hasAutoSplit = slides.some(
    (s) => s.kind === "day" && s.partTotal > 1
  );

  return (
    <div className="card-studio-layout">
      {/* Left: Controls */}
      <section className="card-soft stack-md" aria-labelledby="card-controls-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">残す · SNS で公開しよう</span>
            <h2 id="card-controls-heading" className="section-title">
              旅カードのデザインと保存・共有
            </h2>
          </div>
          <span className="pill pill--auto">
            全 {slides.length} 枚（
            {hasAutoSplit
              ? `超過日あり · 自動分割`
              : `Index + ${snapshotForCard.days.length}日 = n+1`}
            ）
          </span>
        </div>

        {/* Version & Ratio */}
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="card-version-select">どのバージョンを残す・公開する？</label>
            <select
              id="card-version-select"
              value={settings.targetVersion}
              onChange={(e) => {
                updateSettings({ targetVersion: e.target.value });
                setActiveSlideIdx(0);
              }}
            >
              <option value="prepare">下書き（いま編集中の内容）</option>
              {store.commits.map((c) => (
                <option key={c.tag} value={c.tag}>
                  {c.tag}（{c.note}）
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="card-ratio-select">カード比率（Instagram向け）</label>
            <select
              id="card-ratio-select"
              value={settings.aspectRatio}
              onChange={(e) =>
                updateSettings({
                  aspectRatio: e.target.value as CardAspectRatio,
                })
              }
            >
              <option value="4:5">4:5 縦長（1080 × 1350）</option>
              <option value="1:1">1:1 スクエア（1080 × 1080）</option>
            </select>
          </div>
        </div>

        {/* Mood copy manual editor + suggestions */}
        <div className="field">
          <label htmlFor="mood-copy-input">
            旅のひとこと（ムードコピー · 手編集）
          </label>
          <textarea
            id="mood-copy-input"
            rows={2}
            value={store.draft.moodCopy}
            onChange={(e) =>
              onUpdateStore((prev) => ({
                ...prev,
                draft: { ...prev.draft, moodCopy: e.target.value },
              }))
            }
            placeholder="帰り道に浮かんだひとことを自由に書いてください"
          />
          <div className="suggestion-chips" aria-label="ムードコピー自動提案">
            {MOOD_COPY_SUGGESTIONS.map((s, idx) => (
              <button
                key={idx}
                type="button"
                className="suggestion-chip"
                onClick={() =>
                  onUpdateStore((prev) => ({
                    ...prev,
                    draft: { ...prev.draft, moodCopy: s },
                  }))
                }
              >
                候補{idx + 1}
              </button>
            ))}
          </div>
        </div>

        {/* 5 Taste Themes */}
        <fieldset className="theme-fieldset">
          <legend>テイストテーマ（5種類）</legend>
          <div className="theme-grid">
            {CARD_THEME_LIST.map((t) => {
              const checked = settings.themeId === t.id;
              return (
                <label
                  key={t.id}
                  className={`theme-swatch ${checked ? "is-checked" : ""}`}
                >
                  <input
                    type="radio"
                    name="card-theme"
                    value={t.id}
                    checked={checked}
                    onChange={() =>
                      updateSettings({ themeId: t.id as CardThemeId })
                    }
                    className="visually-hidden"
                  />
                  <span
                    className="theme-swatch__dot"
                    style={{
                      background: `linear-gradient(135deg, ${t.bg} 45%, ${t.accent} 45%)`,
                    }}
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{t.name}</strong>
                    <small>{t.tagline}</small>
                  </span>
                </label>
              );
            })}
          </div>
        </fieldset>

        {/* Font & Hybrid Pagination threshold */}
        <div className="form-grid-2">
          <div className="field">
            <label htmlFor="card-font-select">フォント選択</label>
            <select
              id="card-font-select"
              value={settings.fontId}
              onChange={(e) =>
                updateSettings({ fontId: e.target.value as CardFontId })
              }
            >
              {CARD_FONT_LIST.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
          </div>

          <div className="field">
            <label htmlFor="one-page-max-select">
              1枚あたり上限（<code>one_page_max</code>）
            </label>
            <select
              id="one-page-max-select"
              value={settings.onePageMax}
              onChange={(e) => {
                updateSettings({ onePageMax: Number(e.target.value) });
                setActiveSlideIdx(0);
              }}
            >
              {[3, 4, 5, 6, 8, 10].map((n) => (
                <option key={n} value={n}>
                  {n} 箇所まで1枚（超過時のみ自動分割）
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="checkbox-inline-group">
          <label className="visited-toggle">
            <input
              type="checkbox"
              checked={settings.showVersionBadge}
              onChange={(e) =>
                updateSettings({ showVersionBadge: e.target.checked })
              }
            />
            <span>バージョン印字（{versionDisplayLabel}）をカードに表示</span>
          </label>
          <label className="visited-toggle">
            <input
              type="checkbox"
              checked={settings.showDriftBadges}
              onChange={(e) =>
                updateSettings({ showDriftBadges: e.target.checked })
              }
            />
            <span>Indexに「ズレ」ひとことバッジを表示</span>
          </label>
        </div>

        <hr className="divider-soft" />

        {/* Caption preview & copy */}
        <div className="field">
          <div className="section-head">
            <label htmlFor="share-caption-textarea">
              SNS / note で公開しよう（投稿文の案）
            </label>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={() => void handleCopyCaption()}
            >
              📋 投稿文をコピー
            </button>
          </div>
          <textarea
            id="share-caption-textarea"
            rows={7}
            readOnly
            value={captionText}
          />
        </div>
      </section>

      {/* Right: Live Canvas Preview & Purpose-driven Export */}
      <section className="card-soft preview-pane" aria-labelledby="card-preview-heading">
        <div className="section-head">
          <div>
            <span className="eyebrow">旅カード プレビュー</span>
            <h2 id="card-preview-heading" className="section-title">
              仕上がりを確認（{safeSlideIdx + 1}/{slides.length}枚）
            </h2>
          </div>
        </div>

        <div className="slide-pills" role="tablist" aria-label="旅カードスライド選択">
          {slides.map((s, idx) => (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={idx === safeSlideIdx}
              className={`slide-pill ${idx === safeSlideIdx ? "is-active" : ""}`}
              onClick={() => setActiveSlideIdx(idx)}
            >
              {s.pageLabel}
            </button>
          ))}
        </div>

        <figure className="canvas-frame">
          <canvas
            ref={canvasRef}
            className="card-canvas"
            aria-label={`旅カードプレビュー: ${currentSlide?.pageLabel ?? ""}`}
          />
          <figcaption className="hint-text">
            {currentSlide?.pageLabel} · 比率 {settings.aspectRatio} · 高解像度画像（PNG）
          </figcaption>
        </figure>

        {/* Purpose-driven action boxes */}
        <div className="purpose-box purpose-box--sns">
          <h3>📱 SNS で公開しよう（Instagram / note）</h3>
          <p className="hint-text">
            スライド用の旅カード画像を保存して、左の投稿文と一緒にシェアできます。
          </p>
          <div className="toolbar-row">
            <button
              type="button"
              className="btn btn--primary"
              onClick={handleDownloadCurrent}
            >
              🖼️ この1枚を画像で保存
            </button>
            <button
              type="button"
              className="btn btn--secondary"
              onClick={handleDownloadAll}
            >
              📦 全 {slides.length} 枚をまとめて保存
            </button>
          </div>
        </div>

        <div className="purpose-box purpose-box--personal">
          <h3>📒 私のスケジュールとして残したい</h3>
          <p className="hint-text">
            自分の旅のしおりや控えとして手元に残せます（あとから読み込み直しもOK）。
          </p>
          <div className="toolbar-row">
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handleSaveMyScheduleJson}
            >
              💾 スケジュールデータを保存（JSON）
            </button>
            <button
              type="button"
              className="btn btn--ghost"
              onClick={handlePrintSchedule}
            >
              🖨️ しおりとして印刷 / PDF保存
            </button>
          </div>
        </div>
      </section>
    </div>
  );
}
