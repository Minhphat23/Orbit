"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

export interface ImageEditorModalProps {
  file: File | null;
  onCancel: () => void;
  onSend: (editedFile: File) => void;
}

interface Point {
  x: number;
  y: number;
}

interface StrokeAction {
  type: "stroke";
  color: string;
  lineWidth: number;
  points: Point[];
}

interface CaptionAction {
  type: "caption";
  text: string;
}

type EditorAction = StrokeAction | CaptionAction;

interface ImageDimensions {
  fullWidth: number;
  fullHeight: number;
  naturalWidth: number;
  naturalHeight: number;
}

const MAX_DIMENSION = 1200;

const BRUSH_COLORS = [
  { value: "#0A49B5", label: "Xanh Cobalt" },
  { value: "#FFFFFF", label: "Trắng" },
  { value: "#162B49", label: "Xanh Đậm" },
] as const;

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function wrapCaptionLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let currentLine = "";

  const pushLongWord = (word: string) => {
    let chunk = "";
    for (const ch of word) {
      const candidate = chunk + ch;
      if (ctx.measureText(candidate).width > maxWidth && chunk.length > 0) {
        lines.push(chunk);
        chunk = ch;
      } else {
        chunk = candidate;
      }
    }
    if (chunk) currentLine = chunk;
  };

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth) {
      currentLine = candidate;
    } else if (!currentLine) {
      pushLongWord(word);
    } else {
      lines.push(currentLine);
      if (ctx.measureText(word).width <= maxWidth) {
        currentLine = word;
      } else {
        currentLine = "";
        pushLongWord(word);
      }
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  return lines;
}

function drawStroke(
  ctx: CanvasRenderingContext2D,
  stroke: StrokeAction,
  offsetX: number,
  offsetY: number
) {
  if (stroke.points.length === 0) return;

  ctx.save();
  ctx.strokeStyle = stroke.color;
  ctx.fillStyle = stroke.color;
  ctx.lineWidth = stroke.lineWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (stroke.points.length === 1) {
    const p = stroke.points[0];
    ctx.beginPath();
    ctx.arc(p.x - offsetX, p.y - offsetY, stroke.lineWidth / 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  ctx.beginPath();
  ctx.moveTo(stroke.points[0].x - offsetX, stroke.points[0].y - offsetY);

  for (let i = 1; i < stroke.points.length - 1; i++) {
    const curr = stroke.points[i];
    const next = stroke.points[i + 1];
    const midX = (curr.x + next.x) / 2 - offsetX;
    const midY = (curr.y + next.y) / 2 - offsetY;
    ctx.quadraticCurveTo(curr.x - offsetX, curr.y - offsetY, midX, midY);
  }

  const last = stroke.points[stroke.points.length - 1];
  ctx.lineTo(last.x - offsetX, last.y - offsetY);
  ctx.stroke();
  ctx.restore();
}

function drawCaptionBanner(
  ctx: CanvasRenderingContext2D,
  text: string,
  canvasWidth: number,
  canvasHeight: number
) {
  const fontSize = Math.min(44, Math.max(18, Math.round(canvasWidth * 0.042)));
  const lineHeight = Math.round(fontSize * 1.3);
  const padX = Math.round(fontSize * 0.85);
  const padY = Math.round(fontSize * 0.45);
  const bottomMargin = Math.max(14, Math.round(canvasHeight * 0.035));
  const maxTextWidth = Math.max(100, canvasWidth * 0.86 - padX * 2);

  ctx.save();
  ctx.font = `700 ${fontSize}px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const lines = wrapCaptionLines(ctx, text, maxTextWidth);
  if (lines.length === 0) {
    ctx.restore();
    return;
  }

  let widestLine = 0;
  for (const line of lines) {
    widestLine = Math.max(widestLine, ctx.measureText(line).width);
  }

  const boxWidth = Math.min(canvasWidth * 0.92, widestLine + padX * 2);
  const boxHeight = lines.length * lineHeight + padY * 2;
  const boxX = (canvasWidth - boxWidth) / 2;
  const boxY = Math.max(8, canvasHeight - bottomMargin - boxHeight);

  drawRoundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, Math.min(18, fontSize * 0.65));
  ctx.fillStyle = "rgba(22, 43, 73, 0.84)";
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.2)";
  ctx.stroke();

  ctx.fillStyle = "#FFFFFF";
  const centerX = canvasWidth / 2;
  const firstLineY = boxY + padY + lineHeight / 2;
  for (let i = 0; i < lines.length; i++) {
    ctx.fillText(lines[i], centerX, firstLineY + i * lineHeight, boxWidth - padX * 1.2);
  }

  ctx.restore();
}

function ImageEditorContent({
  file,
  onCancel,
  onSend,
}: {
  file: File;
  onCancel: () => void;
  onSend: (editedFile: File) => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const activeStrokeRef = useRef<StrokeAction | null>(null);

  const [imageDims, setImageDims] = useState<ImageDimensions | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [cropSquare, setCropSquare] = useState(false);
  const [drawEnabled, setDrawEnabled] = useState(false);
  const [brushColor, setBrushColor] = useState<string>(BRUSH_COLORS[0].value);
  const [captionInput, setCaptionInput] = useState("");
  const [actions, setActions] = useState<EditorAction[]>([]);
  const [isExporting, setIsExporting] = useState(false);

  // Load image from File into an off-DOM HTMLImageElement
  useEffect(() => {
    let cancelled = false;
    const objectUrl = URL.createObjectURL(file);
    const img = new window.Image();

    img.onload = () => {
      if (cancelled) return;
      const natW = img.naturalWidth || img.width;
      const natH = img.naturalHeight || img.height;
      if (!natW || !natH) {
        setLoadError("Không thể đọc kích thước ảnh.");
        return;
      }
      const scale = Math.min(1, MAX_DIMENSION / Math.max(natW, natH));
      const fullWidth = Math.max(1, Math.round(natW * scale));
      const fullHeight = Math.max(1, Math.round(natH * scale));
      imageRef.current = img;
      setImageDims({
        fullWidth,
        fullHeight,
        naturalWidth: natW,
        naturalHeight: natH,
      });
    };

    img.onerror = () => {
      if (cancelled) return;
      setLoadError("Không thể mở tệp ảnh này.");
    };

    img.src = objectUrl;

    return () => {
      cancelled = true;
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(objectUrl);
    };
  }, [file]);

  // Render image + strokes + caption onto the HTML5 canvas whenever state updates
  useEffect(() => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img || !imageDims) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const { fullWidth, fullHeight, naturalWidth, naturalHeight } = imageDims;
    const side = Math.min(fullWidth, fullHeight);
    const targetWidth = cropSquare ? side : fullWidth;
    const targetHeight = cropSquare ? side : fullHeight;
    const offsetX = cropSquare ? (fullWidth - side) / 2 : 0;
    const offsetY = cropSquare ? (fullHeight - side) / 2 : 0;

    if (canvas.width !== targetWidth) canvas.width = targetWidth;
    if (canvas.height !== targetHeight) canvas.height = targetHeight;

    ctx.clearRect(0, 0, targetWidth, targetHeight);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    if (cropSquare) {
      const srcSide = Math.min(naturalWidth, naturalHeight);
      const sx = (naturalWidth - srcSide) / 2;
      const sy = (naturalHeight - srcSide) / 2;
      ctx.drawImage(
        img,
        sx,
        sy,
        srcSide,
        srcSide,
        0,
        0,
        targetWidth,
        targetHeight
      );
    } else {
      ctx.drawImage(img, 0, 0, targetWidth, targetHeight);
    }

    let latestCaption: string | null = null;
    for (const action of actions) {
      if (action.type === "stroke") {
        drawStroke(ctx, action, offsetX, offsetY);
      } else {
        latestCaption = action.text;
      }
    }

    if (latestCaption) {
      drawCaptionBanner(ctx, latestCaption, targetWidth, targetHeight);
    }
  }, [imageDims, cropSquare, actions]);

  // Escape key closes editor
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !isExporting) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onCancel, isExporting]);

  const toFullCanvasPoint = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>): Point | null => {
      const canvas = canvasRef.current;
      if (!canvas || !imageDims) return null;
      const rect = canvas.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) return null;

      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const canvasX = (e.clientX - rect.left) * scaleX;
      const canvasY = (e.clientY - rect.top) * scaleY;

      const side = Math.min(imageDims.fullWidth, imageDims.fullHeight);
      const offsetX = cropSquare ? (imageDims.fullWidth - side) / 2 : 0;
      const offsetY = cropSquare ? (imageDims.fullHeight - side) / 2 : 0;

      return {
        x: canvasX + offsetX,
        y: canvasY + offsetY,
      };
    },
    [imageDims, cropSquare]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawEnabled || !imageDims || isExporting) return;
    const pt = toFullCanvasPoint(e);
    if (!pt) return;

    e.currentTarget.setPointerCapture(e.pointerId);

    const lineWidth = Math.max(
      4,
      Math.round(Math.min(imageDims.fullWidth, imageDims.fullHeight) * 0.008)
    );
    const stroke: StrokeAction = {
      type: "stroke",
      color: brushColor,
      lineWidth,
      points: [pt],
    };
    activeStrokeRef.current = stroke;

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (ctx) {
      const side = Math.min(imageDims.fullWidth, imageDims.fullHeight);
      const offsetX = cropSquare ? (imageDims.fullWidth - side) / 2 : 0;
      const offsetY = cropSquare ? (imageDims.fullHeight - side) / 2 : 0;
      drawStroke(ctx, stroke, offsetX, offsetY);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const stroke = activeStrokeRef.current;
    if (!stroke || !drawEnabled || !imageDims) return;

    const pt = toFullCanvasPoint(e);
    if (!pt) return;

    const prev = stroke.points[stroke.points.length - 1];
    const dx = pt.x - prev.x;
    const dy = pt.y - prev.y;
    if (dx * dx + dy * dy < 2) return;

    stroke.points.push(pt);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (ctx) {
      const side = Math.min(imageDims.fullWidth, imageDims.fullHeight);
      const offsetX = cropSquare ? (imageDims.fullWidth - side) / 2 : 0;
      const offsetY = cropSquare ? (imageDims.fullHeight - side) / 2 : 0;
      ctx.save();
      ctx.strokeStyle = stroke.color;
      ctx.lineWidth = stroke.lineWidth;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(prev.x - offsetX, prev.y - offsetY);
      ctx.lineTo(pt.x - offsetX, pt.y - offsetY);
      ctx.stroke();
      ctx.restore();
    }
  };

  const commitActiveStroke = () => {
    const stroke = activeStrokeRef.current;
    if (!stroke) return;
    activeStrokeRef.current = null;
    if (stroke.points.length > 0) {
      setActions((prev) => [...prev, stroke]);
    }
  };

  const handleApplyCaption = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = captionInput.trim();
    if (!trimmed || !imageDims) return;
    setActions((prev) => [...prev, { type: "caption", text: trimmed }]);
    setCaptionInput("");
  };

  const handleUndo = () => {
    activeStrokeRef.current = null;
    setActions((prev) => prev.slice(0, -1));
  };

  const handleReset = () => {
    activeStrokeRef.current = null;
    setActions([]);
    setCropSquare(false);
    setCaptionInput("");
  };

  const handleSend = () => {
    const canvas = canvasRef.current;
    if (!canvas || !imageDims || isExporting) return;

    setIsExporting(true);
    const mimeType = file.type === "image/png" ? "image/png" : "image/jpeg";
    const ext = mimeType === "image/png" ? "png" : "jpg";
    const baseName = file.name.replace(/\.[^/.]+$/, "") || "image";
    const outputName = `${baseName}-edited.${ext}`;

    canvas.toBlob(
      (blob) => {
        if (!blob) {
          setIsExporting(false);
          setLoadError("Không thể xuất ảnh đã chỉnh sửa.");
          return;
        }
        const editedFile = new File([blob], outputName, {
          type: mimeType,
          lastModified: Date.now(),
        });
        setIsExporting(false);
        onSend(editedFile);
      },
      mimeType,
      mimeType === "image/jpeg" ? 0.92 : undefined
    );
  };

  const canUndo = actions.length > 0;
  const canReset = actions.length > 0 || cropSquare;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col bg-page text-ink sm:items-center sm:justify-center sm:bg-black/45 sm:p-4 sm:backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="Chỉnh ảnh"
    >
      <div className="flex h-full w-full flex-col overflow-hidden bg-page sm:h-auto sm:max-h-[92vh] sm:max-w-2xl sm:rounded-3xl sm:border sm:border-line sm:shadow-xl">
        {/* Top Bar */}
        <header className="flex shrink-0 items-center justify-between border-b border-line bg-surface px-4 py-3">
          <button
            type="button"
            onClick={onCancel}
            disabled={isExporting}
            className="rounded-xl px-2.5 py-1.5 text-sm font-medium text-muted transition hover:bg-page hover:text-ink disabled:opacity-50"
          >
            Hủy
          </button>

          <h2 className="text-base font-semibold text-ink">Chỉnh ảnh</h2>

          <button
            type="button"
            onClick={handleSend}
            disabled={!imageDims || isExporting || Boolean(loadError)}
            className="rounded-xl bg-cobalt px-4 py-1.5 text-sm font-semibold text-white transition hover:bg-cobalt-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isExporting ? "Đang gửi..." : "Gửi"}
          </button>
        </header>

        {/* Canvas Viewport */}
        <div className="relative flex min-h-0 flex-1 items-center justify-center overflow-hidden bg-page p-3 sm:p-5">
          {loadError ? (
            <div className="rounded-2xl border border-line bg-surface px-5 py-4 text-center text-sm text-muted">
              {loadError}
            </div>
          ) : (
            <>
              {!imageDims && (
                <div className="flex items-center gap-2 text-sm text-muted">
                  <span className="h-4 w-4 animate-spin rounded-full border-2 border-cobalt border-t-transparent" />
                  Đang tải ảnh...
                </div>
              )}
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={commitActiveStroke}
                onPointerCancel={commitActiveStroke}
                className={`max-h-[54vh] max-w-full rounded-2xl border border-line bg-surface object-contain shadow-sm touch-none select-none ${
                  !imageDims ? "hidden" : ""
                } ${drawEnabled ? "cursor-crosshair" : "cursor-default"}`}
              />
            </>
          )}
        </div>

        {/* Bottom Mobile Toolbar */}
        <div className="shrink-0 space-y-2.5 border-t border-line bg-surface px-3 py-3 sm:px-4">
          {/* Primary tool controls */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {/* Cắt vuông 1:1 */}
              <button
                type="button"
                onClick={() => setCropSquare((prev) => !prev)}
                aria-pressed={cropSquare}
                disabled={!imageDims}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-45 ${
                  cropSquare
                    ? "border-cobalt bg-cobalt-tint text-cobalt"
                    : "border-line bg-page text-ink hover:border-cobalt/50"
                }`}
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <rect x="4" y="4" width="16" height="16" rx="2" />
                </svg>
                <span>Cắt vuông 1:1</span>
              </button>

              {/* Vẽ bút */}
              <button
                type="button"
                onClick={() => setDrawEnabled((prev) => !prev)}
                aria-pressed={drawEnabled}
                disabled={!imageDims}
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition disabled:opacity-45 ${
                  drawEnabled
                    ? "border-cobalt bg-cobalt text-white"
                    : "border-line bg-page text-ink hover:border-cobalt/50"
                }`}
              >
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M12 19l7-7 3 3-7 7-3-3z" />
                  <path d="M18 13l-1.5-7.5L2 2l3.5 14.5L13 18l5-5z" />
                </svg>
                <span>Vẽ bút</span>
              </button>

              {/* 3 Brush Colors */}
              <div
                className="flex items-center gap-1.5 rounded-xl border border-line bg-page px-2 py-1.5"
                role="radiogroup"
                aria-label="Màu bút vẽ"
              >
                {BRUSH_COLORS.map((swatch) => {
                  const selected = brushColor === swatch.value;
                  return (
                    <button
                      key={swatch.value}
                      type="button"
                      onClick={() => {
                        setBrushColor(swatch.value);
                        setDrawEnabled(true);
                      }}
                      aria-label={swatch.label}
                      aria-checked={selected}
                      role="radio"
                      disabled={!imageDims}
                      style={{ backgroundColor: swatch.value }}
                      className={`h-6 w-6 rounded-full border transition ${
                        selected
                          ? "scale-110 border-cobalt ring-2 ring-cobalt ring-offset-1 ring-offset-page"
                          : "border-line hover:scale-105"
                      }`}
                    />
                  );
                })}
              </div>
            </div>

            {/* Undo & Reset */}
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleUndo}
                disabled={!canUndo || isExporting}
                className="inline-flex items-center gap-1 rounded-xl border border-line bg-page px-2.5 py-2 text-xs font-medium text-ink transition hover:border-cobalt/50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M9 14L4 9l5-5" />
                  <path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                </svg>
                <span>Hoàn tác</span>
              </button>

              <button
                type="button"
                onClick={handleReset}
                disabled={!canReset || isExporting}
                className="inline-flex items-center gap-1 rounded-xl border border-line bg-page px-2.5 py-2 text-xs font-medium text-muted transition hover:border-cobalt/50 hover:text-ink disabled:cursor-not-allowed disabled:opacity-40"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  aria-hidden="true"
                >
                  <path d="M3 12a9 9 0 1 0 3-6.7L3 8" />
                  <path d="M3 3v5h5" />
                </svg>
                <span>Đặt lại</span>
              </button>
            </div>
          </div>

          {/* Caption input row */}
          <form onSubmit={handleApplyCaption} className="flex items-center gap-2">
            <input
              type="text"
              value={captionInput}
              onChange={(e) => setCaptionInput(e.target.value)}
              placeholder="Thêm chữ..."
              maxLength={120}
              disabled={!imageDims || isExporting}
              className="min-w-0 flex-1 rounded-xl border border-line bg-page px-3 py-2 text-sm text-ink placeholder:text-muted focus:border-cobalt focus:outline-none disabled:opacity-50"
            />
            <button
              type="submit"
              disabled={!captionInput.trim() || !imageDims || isExporting}
              className="shrink-0 rounded-xl bg-cobalt-tint px-3.5 py-2 text-xs font-semibold text-cobalt transition hover:bg-cobalt hover:text-white disabled:cursor-not-allowed disabled:opacity-45"
            >
              Gắn chữ
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}

export function ImageEditorModal({
  file,
  onCancel,
  onSend,
}: ImageEditorModalProps) {
  if (!file) return null;

  const fileKey = `${file.name}-${file.size}-${file.lastModified}`;
  return (
    <ImageEditorContent
      key={fileKey}
      file={file}
      onCancel={onCancel}
      onSend={onSend}
    />
  );
}

export default ImageEditorModal;
