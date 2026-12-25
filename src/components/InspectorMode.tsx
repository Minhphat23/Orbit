"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";

export const INSPECTOR_TOGGLE_EVENT = "kabanio:toggle-inspector";

interface TooltipState {
  title: string;
  description: string;
  x: number;
  y: number;
}

const INTERACTIVE_SELECTOR = "button, a, select, input, [data-tip]";

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  if (target.isContentEditable) return true;
  return Boolean(target.closest("[contenteditable='true'], [contenteditable='']"));
}

function getFallbackTagLabel(el: HTMLElement): string {
  const tag = el.tagName;
  if (tag === "A") return "Liên kết";
  if (tag === "SELECT") return "Danh sách chọn";
  if (tag === "INPUT") return "Ô nhập liệu";
  if (tag === "BUTTON") return "Nút thao tác";
  return "Thành phần tương tác";
}

function describeElement(el: HTMLElement): { title: string; description: string } {
  const dataTip = el.getAttribute("data-tip")?.trim() || "";
  const titleAttr = el.getAttribute("title")?.trim() || "";
  const ariaLabel = el.getAttribute("aria-label")?.trim() || "";
  const placeholder =
    el instanceof HTMLInputElement ? el.placeholder.trim() : "";
  const rawText = (el.textContent ?? "").replace(/\s+/g, " ").trim();
  const compactText =
    rawText.length > 56 ? `${rawText.slice(0, 53)}...` : rawText;

  const heading =
    compactText ||
    placeholder ||
    ariaLabel ||
    titleAttr ||
    dataTip ||
    getFallbackTagLabel(el);

  let description = dataTip || titleAttr || ariaLabel;

  if (!description || description === heading) {
    const tag = el.tagName;
    if (tag === "A") {
      description =
        "Liên kết điều hướng: bấm để mở trang hoặc khu vực tương ứng.";
    } else if (tag === "SELECT") {
      description =
        "Menu lựa chọn: bấm để thay đổi chế độ hoặc giá trị hiển thị.";
    } else if (tag === "INPUT") {
      const inputType = (el as HTMLInputElement).type;
      description =
        inputType === "checkbox" || inputType === "radio"
          ? "Ô đánh dấu: bấm để bật hoặc tắt tùy chọn này."
          : "Ô nhập liệu: dùng để nhập hoặc tìm kiếm thông tin.";
    } else if (tag === "BUTTON") {
      description =
        "Nút chức năng: bấm để thực hiện thao tác hiển thị trên nhãn.";
    } else {
      description = "Thành phần tương tác có hướng dẫn nhanh.";
    }
  }

  const isDisabled =
    (el as HTMLButtonElement | HTMLInputElement | HTMLSelectElement).disabled ===
    true;
  if (isDisabled) {
    description = `${description} (Hiện đang tạm khóa)`;
  }

  return { title: heading, description };
}

function computeTooltipPosition(
  clientX: number,
  clientY: number,
  el: HTMLElement
): { x: number; y: number } {
  if (typeof window === "undefined") return { x: 16, y: 80 };

  let baseX = clientX;
  let baseY = clientY;
  if (baseX === 0 && baseY === 0) {
    const rect = el.getBoundingClientRect();
    baseX = rect.left + rect.width / 2;
    baseY = rect.bottom;
  }

  const maxWidth = 300;
  const x = Math.min(
    Math.max(12, baseX + 14),
    Math.max(12, window.innerWidth - maxWidth - 12)
  );
  const flipUp = baseY > window.innerHeight - 135;
  const y = flipUp
    ? Math.max(12, baseY - 100)
    : Math.min(baseY + 18, Math.max(12, window.innerHeight - 100));

  return { x, y };
}

export function InspectorMode() {
  const [active, setActive] = useState(false);
  const [tooltip, setTooltip] = useState<TooltipState | null>(null);
  const highlightedRef = useRef<HTMLElement | null>(null);

  const clearHighlight = useCallback(() => {
    if (highlightedRef.current) {
      highlightedRef.current.classList.remove("inspector-highlight");
      highlightedRef.current = null;
    }
  }, []);

  const exitInspector = useCallback(() => {
    setActive(false);
    setTooltip(null);
    clearHighlight();
  }, [clearHighlight]);

  const toggleInspector = useCallback(() => {
    setActive((prev) => {
      const next = !prev;
      if (!next) {
        setTooltip(null);
        clearHighlight();
      }
      return next;
    });
  }, [clearHighlight]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (active) {
          e.preventDefault();
          exitInspector();
        }
        return;
      }

      if (
        e.key === "/" &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        !isEditableTarget(e.target) &&
        !isEditableTarget(document.activeElement)
      ) {
        e.preventDefault();
        toggleInspector();
      }
    };

    const handleToggleEvent = () => {
      toggleInspector();
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener(INSPECTOR_TOGGLE_EVENT, handleToggleEvent);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener(INSPECTOR_TOGGLE_EVENT, handleToggleEvent);
    };
  }, [active, exitInspector, toggleInspector]);

  useEffect(() => {
    if (!active) {
      document.body.classList.remove("inspector-active");
      clearHighlight();
      return;
    }

    document.body.classList.add("inspector-active");

    const inspectAtTarget = (
      target: EventTarget | null,
      clientX: number,
      clientY: number
    ) => {
      if (!(target instanceof Element)) {
        clearHighlight();
        setTooltip(null);
        return;
      }

      if (target.closest("[data-inspector-ui='true']")) {
        clearHighlight();
        setTooltip(null);
        return;
      }

      const el = target.closest<HTMLElement>(INTERACTIVE_SELECTOR);
      if (!el || el.closest("[data-inspector-ui='true']")) {
        clearHighlight();
        setTooltip(null);
        return;
      }

      if (highlightedRef.current && highlightedRef.current !== el) {
        highlightedRef.current.classList.remove("inspector-highlight");
      }
      el.classList.add("inspector-highlight");
      highlightedRef.current = el;

      const { title, description } = describeElement(el);
      const { x, y } = computeTooltipPosition(clientX, clientY, el);
      setTooltip({ title, description, x, y });
    };

    const handlePointerMove = (e: PointerEvent) => {
      inspectAtTarget(e.target, e.clientX, e.clientY);
    };

    const handleClick = (e: MouseEvent) => {
      if (
        e.target instanceof Element &&
        e.target.closest("[data-inspector-ui='true']")
      ) {
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      inspectAtTarget(e.target, e.clientX, e.clientY);
    };

    document.addEventListener("pointermove", handlePointerMove, {
      capture: true,
    });
    document.addEventListener("click", handleClick, { capture: true });

    return () => {
      document.body.classList.remove("inspector-active");
      document.removeEventListener("pointermove", handlePointerMove, {
        capture: true,
      });
      document.removeEventListener("click", handleClick, { capture: true });
      clearHighlight();
    };
  }, [active, clearHighlight]);

  if (!active) return null;

  return (
    <>
      <div
        data-inspector-ui="true"
        role="status"
        className="fixed top-16 inset-x-3 z-[90] max-w-2xl mx-auto flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-indigo-400/50 bg-slate-900/95 px-4 py-2.5 text-xs font-medium text-white shadow-2xl backdrop-blur-md sm:text-sm"
      >
        <span>
          🔍 Chế độ Soi hướng dẫn: Rê chuột (hoặc chạm) vào nút bất kỳ để xem
          giải thích • Bấm ESC để thoát
        </span>
        <button
          type="button"
          onClick={exitInspector}
          className="shrink-0 rounded-xl bg-white/15 px-3 py-1 text-xs font-semibold text-white transition hover:bg-white/25"
        >
          Thoát
        </button>
      </div>

      {tooltip && (
        <div
          data-inspector-ui="true"
          style={{ left: tooltip.x, top: tooltip.y }}
          className="pointer-events-none fixed z-[95] max-w-[300px] rounded-xl border border-white/15 bg-slate-950/95 px-3.5 py-2.5 text-left text-white shadow-2xl backdrop-blur-md"
        >
          <p className="text-xs font-semibold text-indigo-300 break-words">
            {tooltip.title}
          </p>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-200 break-words">
            {tooltip.description}
          </p>
        </div>
      )}
    </>
  );
}

export default InspectorMode;
