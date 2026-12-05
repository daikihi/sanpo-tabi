import { CARD_FONTS, CARD_THEMES } from "../domain/cardThemes";
import type { DayCardSlide, IndexCardSlide, TripCardSlide } from "../domain/cardDeck";
import {
  SPOT_CATEGORY_ICONS,
  type CardAspectRatio,
  type CardFontId,
  type CardThemeId,
} from "../domain/types";

export interface RenderCardOptions {
  slide: TripCardSlide;
  themeId: CardThemeId;
  fontId: CardFontId;
  aspectRatio: CardAspectRatio;
  showVersionBadge: boolean;
  showDriftBadges: boolean;
  slideIndex: number;
  totalSlides: number;
}

function getDimensions(aspectRatio: CardAspectRatio): { width: number; height: number } {
  return aspectRatio === "1:1"
    ? { width: 1080, height: 1080 }
    : { width: 1080, height: 1350 };
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapJapaneseText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const chars = Array.from(text.trim());
  if (chars.length === 0) return [];
  const lines: string[] = [];
  let current = "";

  for (const ch of chars) {
    if (ch === "\n") {
      lines.push(current);
      current = "";
      if (lines.length >= maxLines) break;
      continue;
    }
    const next = current + ch;
    if (ctx.measureText(next).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
      if (lines.length >= maxLines) break;
    } else {
      current = next;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  if (lines.length === maxLines && chars.join("").length > lines.join("").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] =
      last.length > 1 ? `${last.slice(0, -1)}…` : `${last}…`;
  }
  return lines;
}

function drawPill(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  bg: string,
  fg: string,
  font: string,
  padX = 20,
  height = 42
): number {
  ctx.font = font;
  const textWidth = ctx.measureText(text).width;
  const width = textWidth + padX * 2;
  drawRoundedRect(ctx, x, y, width, height, height / 2);
  ctx.fillStyle = bg;
  ctx.fill();
  ctx.fillStyle = fg;
  ctx.textBaseline = "middle";
  ctx.fillText(text, x + padX, y + height / 2 + 1);
  return width;
}

function renderIndexSlide(
  ctx: CanvasRenderingContext2D,
  slide: IndexCardSlide,
  opts: RenderCardOptions,
  width: number,
  height: number
): void {
  const theme = CARD_THEMES[opts.themeId];
  const font = CARD_FONTS[opts.fontId].canvasFamily;
  const pad = 72;
  const contentW = width - pad * 2;

  let y = 84;

  // Top header row: Brand + Version + Page
  ctx.font = `700 24px ${font}`;
  ctx.fillStyle = theme.accent;
  ctx.textBaseline = "middle";
  ctx.fillText("SANPO-TABI", pad, y);

  let rightX = width - pad;
  const pageText = `${opts.slideIndex + 1} / ${opts.totalSlides}`;
  ctx.font = `600 22px ${font}`;
  const pageW = ctx.measureText(pageText).width;
  ctx.fillStyle = theme.inkMuted;
  ctx.fillText(pageText, rightX - pageW, y);
  rightX -= pageW + 22;

  if (opts.showVersionBadge) {
    const badgeText = slide.versionTag.toUpperCase();
    ctx.font = `700 20px ${font}`;
    const bw = ctx.measureText(badgeText).width + 32;
    drawPill(
      ctx,
      badgeText,
      rightX - bw,
      y - 19,
      theme.accent,
      theme.accentInk,
      `700 20px ${font}`,
      16,
      38
    );
  }

  y += 58;

  // Accent bar
  drawRoundedRect(ctx, pad, y, 76, 8, 4);
  ctx.fillStyle = theme.accent;
  ctx.fill();
  y += 38;

  // Title
  ctx.font = `700 54px ${font}`;
  ctx.fillStyle = theme.ink;
  ctx.textBaseline = "top";
  const titleLines = wrapJapaneseText(ctx, slide.title, contentW, 2);
  for (const line of titleLines) {
    ctx.fillText(line, pad, y);
    y += 68;
  }

  if (slide.subtitle) {
    ctx.font = `500 26px ${font}`;
    ctx.fillStyle = theme.inkMuted;
    const subLines = wrapJapaneseText(ctx, slide.subtitle, contentW, 1);
    for (const line of subLines) {
      ctx.fillText(line, pad, y);
      y += 40;
    }
  }

  y += 16;

  // Mood copy quote card
  if (slide.moodCopy.trim()) {
    ctx.font = `500 28px ${font}`;
    const moodLines = wrapJapaneseText(ctx, slide.moodCopy, contentW - 64, 3);
    const boxH = Math.max(106, moodLines.length * 42 + 44);
    drawRoundedRect(ctx, pad, y, contentW, boxH, 22);
    ctx.fillStyle = theme.panelBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Left accent stripe
    drawRoundedRect(ctx, pad + 18, y + 20, 6, boxH - 40, 3);
    ctx.fillStyle = theme.accent;
    ctx.fill();

    ctx.fillStyle = theme.ink;
    ctx.textBaseline = "top";
    moodLines.forEach((line, i) => {
      ctx.fillText(line, pad + 40, y + 24 + i * 42);
    });
    y += boxH + 28;
  }

  // Stats strip (Days / Spots / Distance - Distance-based only)
  const statW = (contentW - 28) / 3;
  const statH = 112;
  const stats = [
    { label: "DAYS", value: `${slide.dayCount}日間` },
    { label: "SPOTS", value: `${slide.totalSpots}箇所` },
    { label: "DISTANCE (目安)", value: `${slide.totalArterialKm.toFixed(1)} km` },
  ];
  stats.forEach((st, idx) => {
    const sx = pad + idx * (statW + 14);
    drawRoundedRect(ctx, sx, y, statW, statH, 18);
    ctx.fillStyle = theme.panelBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `600 18px ${font}`;
    ctx.fillStyle = theme.inkMuted;
    ctx.textBaseline = "top";
    ctx.fillText(st.label, sx + 22, y + 20);

    ctx.font = `700 34px ${font}`;
    ctx.fillStyle = theme.ink;
    ctx.fillText(st.value, sx + 22, y + 52);
  });
  y += statH + 24;

  // Transport badges
  let tx = pad;
  for (const label of slide.transportSummary.slice(0, 4)) {
    const w = drawPill(
      ctx,
      label,
      tx,
      y,
      theme.accentSoft,
      theme.accent,
      `600 22px ${font}`,
      18,
      40
    );
    tx += w + 12;
  }
  y += 62;

  // Day Index list
  const maxDayCards = height > 1200 ? 3 : 2;
  const shownDays = slide.dayPreviews.slice(0, maxDayCards);
  for (const dp of shownDays) {
    const rowH = 96;
    drawRoundedRect(ctx, pad, y, contentW, rowH, 18);
    ctx.fillStyle = theme.panelBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.font = `700 24px ${font}`;
    ctx.fillStyle = theme.ink;
    ctx.textBaseline = "top";
    const dayHead = wrapJapaneseText(ctx, dp.title, contentW - 190, 1)[0] ?? dp.title;
    ctx.fillText(dayHead, pad + 24, y + 18);

    ctx.font = `600 22px ${font}`;
    ctx.fillStyle = theme.accent;
    const distTxt = `${dp.distanceKm.toFixed(1)}km`;
    const dw = ctx.measureText(distTxt).width;
    ctx.fillText(distTxt, pad + contentW - 24 - dw, y + 20);

    ctx.font = `500 21px ${font}`;
    ctx.fillStyle = theme.inkMuted;
    const routeTxt = `${dp.startName}  →  ${dp.goalName}（${dp.spotCount}箇所）`;
    const routeLine = wrapJapaneseText(ctx, routeTxt, contentW - 48, 1)[0] ?? routeTxt;
    ctx.fillText(routeLine, pad + 24, y + 54);
    y += rowH + 14;
  }

  // Drift badges (if enabled and space allows)
  if (opts.showDriftBadges && slide.driftBadges.length > 0 && y < height - 170) {
    y += 6;
    ctx.font = `700 20px ${font}`;
    ctx.fillStyle = theme.inkMuted;
    ctx.textBaseline = "top";
    ctx.fillText("予定と実際のズレメモ", pad, y);
    y += 32;

    let bx = pad;
    let rows = 0;
    for (const badge of slide.driftBadges) {
      ctx.font = `600 20px ${font}`;
      const estW = ctx.measureText(badge).width + 32;
      if (bx + estW > width - pad && bx > pad) {
        bx = pad;
        y += 46;
        rows++;
        if (rows >= 2) break;
      }
      const w = drawPill(
        ctx,
        badge,
        bx,
        y,
        theme.badgeBg,
        theme.badgeInk,
        `600 20px ${font}`,
        16,
        38
      );
      bx += w + 10;
    }
  }

  // Footer note
  const footerY = height - 66;
  ctx.font = `500 18px ${font}`;
  ctx.fillStyle = theme.inkMuted;
  ctx.textBaseline = "middle";
  const footerText = slide.privacyMasked
    ? "※表示上の起点・終点を差し替え済み / 距離ベース概算（速度非考慮）"
    : "※幹線道路ベース距離目安（速度非考慮・現地状況はカーナビ等で確認）";
  ctx.fillText(footerText, pad, footerY);
}

function renderDaySlide(
  ctx: CanvasRenderingContext2D,
  slide: DayCardSlide,
  opts: RenderCardOptions,
  width: number,
  height: number
): void {
  const theme = CARD_THEMES[opts.themeId];
  const font = CARD_FONTS[opts.fontId].canvasFamily;
  const pad = 72;
  const contentW = width - pad * 2;
  let y = 84;

  // Header
  drawPill(
    ctx,
    slide.pageLabel,
    pad,
    y - 20,
    theme.accent,
    theme.accentInk,
    `700 22px ${font}`,
    20,
    40
  );

  let rightX = width - pad;
  const pageText = `${opts.slideIndex + 1} / ${opts.totalSlides}`;
  ctx.font = `600 22px ${font}`;
  const pageW = ctx.measureText(pageText).width;
  ctx.fillStyle = theme.inkMuted;
  ctx.textBaseline = "middle";
  ctx.fillText(pageText, rightX - pageW, y);
  rightX -= pageW + 20;

  if (opts.showVersionBadge) {
    const vTxt = slide.versionTag.toUpperCase();
    ctx.font = `700 19px ${font}`;
    const vw = ctx.measureText(vTxt).width + 28;
    drawPill(
      ctx,
      vTxt,
      rightX - vw,
      y - 18,
      theme.accentSoft,
      theme.accent,
      `700 19px ${font}`,
      14,
      36
    );
  }

  y += 50;

  // Day Title
  ctx.font = `700 40px ${font}`;
  ctx.fillStyle = theme.ink;
  ctx.textBaseline = "top";
  const dayTitleLine =
    wrapJapaneseText(ctx, slide.dayTitle, contentW, 1)[0] ?? slide.dayTitle;
  ctx.fillText(dayTitleLine, pad, y);
  y += 54;

  // Meta row
  ctx.font = `500 22px ${font}`;
  ctx.fillStyle = theme.inkMuted;
  ctx.fillText(
    `距離目安 約${slide.dayTotalKm.toFixed(1)}km  ·  滞在計 ${slide.dayStayMinutes}分  ·  ${slide.orderModeLabel}`,
    pad,
    y
  );
  y += 48;

  // Timeline list
  const availableH = height - y - 104;
  const count = Math.max(1, slide.spots.length);
  const slotH = Math.min(168, Math.floor(availableH / count));

  slide.spots.forEach((entry, i) => {
    const rowY = y + i * slotH;
    const nodeX = pad + 26;
    const nodeY = rowY + 34;

    // Vertical connector line
    if (i < slide.spots.length - 1) {
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo(nodeX, nodeY + 22);
      ctx.lineTo(nodeX, rowY + slotH + 12);
      ctx.stroke();
    }

    // Node circle
    ctx.beginPath();
    ctx.arc(nodeX, nodeY, 22, 0, Math.PI * 2);
    ctx.fillStyle =
      entry.isStart || entry.isGoal ? theme.accent : theme.panelBg;
    ctx.fill();
    ctx.strokeStyle = theme.accent;
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.font = `700 20px ${font}`;
    ctx.fillStyle =
      entry.isStart || entry.isGoal ? theme.accentInk : theme.accent;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const nodeLabel = entry.isStart
      ? "S"
      : entry.isGoal
        ? "G"
        : String(entry.orderNumber);
    ctx.fillText(nodeLabel, nodeX, nodeY + 1);
    ctx.textAlign = "left";

    // Card panel
    const cardX = pad + 68;
    const cardW = contentW - 68;
    const cardH = Math.min(110, slotH - (entry.nextLegLabel ? 44 : 16));
    drawRoundedRect(ctx, cardX, rowY + 4, cardW, cardH, 16);
    ctx.fillStyle = theme.panelBg;
    ctx.fill();
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const icon = SPOT_CATEGORY_ICONS[entry.spot.category] ?? "📍";
    ctx.font = `700 25px ${font}`;
    ctx.fillStyle = theme.ink;
    ctx.textBaseline = "top";
    const nameLine =
      wrapJapaneseText(ctx, `${icon} ${entry.spot.name}`, cardW - 150, 1)[0] ??
      entry.spot.name;
    ctx.fillText(nameLine, cardX + 20, rowY + 18);

    // Stay duration
    ctx.font = `600 20px ${font}`;
    ctx.fillStyle = theme.inkMuted;
    const stayText = `滞在 ${entry.spot.stayMinutes}分`;
    const stayW = ctx.measureText(stayText).width;
    ctx.fillText(stayText, cardX + cardW - 20 - stayW, rowY + 21);

    if (entry.spot.memo && cardH >= 88) {
      ctx.font = `500 20px ${font}`;
      ctx.fillStyle = theme.inkMuted;
      const memoLine =
        wrapJapaneseText(ctx, entry.spot.memo, cardW - 40, 1)[0] ??
        entry.spot.memo;
      ctx.fillText(memoLine, cardX + 20, rowY + 56);
    }

    // Leg pill below card
    if (entry.nextLegLabel) {
      ctx.font = `600 18px ${font}`;
      ctx.fillStyle = theme.accent;
      ctx.textBaseline = "top";
      const legLine =
        wrapJapaneseText(ctx, `↓  ${entry.nextLegLabel}`, cardW - 20, 1)[0] ??
        `↓  ${entry.nextLegLabel}`;
      ctx.fillText(legLine, cardX + 16, rowY + cardH + 11);
    }
  });

  // Footer
  const footerY = height - 56;
  ctx.font = `500 17px ${font}`;
  ctx.fillStyle = theme.inkMuted;
  ctx.textBaseline = "middle";
  const carNote = slide.hasCarLeg
    ? "※距離ベース概算（速度非考慮）· 車利用時は現地やカーナビ等で確認"
    : "※距離ベース概算（速度非考慮）· Sanpo-tabi";
  ctx.fillText(carNote, pad, footerY);
}

export function renderSlideToCanvas(
  canvas: HTMLCanvasElement,
  opts: RenderCardOptions
): void {
  const { width, height } = getDimensions(opts.aspectRatio);
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const theme = CARD_THEMES[opts.themeId];
  const grad = ctx.createLinearGradient(0, 0, width, height);
  grad.addColorStop(0, theme.bg);
  grad.addColorStop(1, theme.bgGradientEnd);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, height);

  // Subtle decorative border frame
  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 2;
  drawRoundedRect(ctx, 32, 32, width - 64, height - 64, 28);
  ctx.stroke();

  if (opts.slide.kind === "index") {
    renderIndexSlide(ctx, opts.slide, opts, width, height);
  } else {
    renderDaySlide(ctx, opts.slide, opts, width, height);
  }
}

export function downloadSlideAsPng(
  opts: RenderCardOptions,
  filenamePrefix: string
): void {
  const canvas = document.createElement("canvas");
  renderSlideToCanvas(canvas, opts);
  const url = canvas.toDataURL("image/png");
  const a = document.createElement("a");
  a.href = url;
  a.download = `${filenamePrefix}-${String(opts.slideIndex + 1).padStart(2, "0")}-${opts.slide.id}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
