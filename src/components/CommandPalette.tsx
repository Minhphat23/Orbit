"use client";

import { useRouter } from "next/navigation";
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTheme } from "@/components/ThemeProvider";
import { THEME_OPTIONS } from "@/lib/profile";
import { listUserProjects } from "@/lib/projects";
import type { ProjectWithProgress, ThemeId } from "@/types/database";

interface PaletteItem {
  id: string;
  group: "Điều hướng" | "Dự án" | "Giao diện";
  label: string;
  hint?: string;
  keywords: string;
  onSelect: () => void;
}

export const CommandPalette: React.FC = () => {
  const router = useRouter();
  const { userId, theme, setTheme } = useTheme();

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [projects, setProjects] = useState<ProjectWithProgress[]>([]);
  const [loadingProjects, setLoadingProjects] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);

  const closePalette = useCallback(() => {
    setOpen(false);
  }, []);

  const openPalette = useCallback(() => {
    setQuery("");
    setActiveIndex(0);
    if (userId) {
      setLoadingProjects(true);
    }
    setOpen(true);
  }, [userId]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        if (open) {
          closePalette();
        } else {
          openPalette();
        }
        return;
      }

      if (e.key === "Escape" && open) {
        e.preventDefault();
        closePalette();
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, openPalette, closePalette]);

  useEffect(() => {
    if (!open) return;
    const frame = window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    if (!open || !userId) return;
    let cancelled = false;

    listUserProjects(userId)
      .then((list) => {
        if (!cancelled) {
          setProjects(list);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setProjects([]);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoadingProjects(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [open, userId]);

  const items = useMemo<PaletteItem[]>(() => {
    const navItems: PaletteItem[] = [
      {
        id: "nav-projects",
        group: "Điều hướng",
        label: "📁 Danh sách dự án",
        hint: "/projects",
        keywords: "du an danh sach projects home",
        onSelect: () => {
          closePalette();
          router.push("/projects");
        },
      },
      {
        id: "nav-my-tasks",
        group: "Điều hướng",
        label: "✅ Việc của tôi",
        hint: "/projects/my-tasks",
        keywords: "viec cua toi my tasks cong viec",
        onSelect: () => {
          closePalette();
          router.push("/projects/my-tasks");
        },
      },
      {
        id: "nav-settings",
        group: "Điều hướng",
        label: "🎨 Cá nhân hóa",
        hint: "/projects/settings",
        keywords: "ca nhan hoa cai dat settings theme mascot",
        onSelect: () => {
          closePalette();
          router.push("/projects/settings");
        },
      },
    ];

    const projectItems: PaletteItem[] = projects.map((project) => ({
      id: `project-${project.id}`,
      group: "Dự án",
      label: `📂 ${project.name}`,
      hint: `${project.progress}% (${project.done_tasks}/${project.total_tasks})`,
      keywords: `du an project ${project.name} ${project.description ?? ""}`,
      onSelect: () => {
        closePalette();
        router.push(`/projects/${project.id}`);
      },
    }));

    const themeItems: PaletteItem[] = THEME_OPTIONS.map((opt) => ({
      id: `theme-${opt.id}`,
      group: "Giao diện",
      label: `✨ Giao diện: ${opt.name}`,
      hint: theme === opt.id ? "Đang bật" : "Chuyển ngay",
      keywords: `theme giao dien mau ${opt.name} ${opt.id}`,
      onSelect: () => {
        void setTheme(opt.id as ThemeId);
        closePalette();
      },
    }));

    return [...navItems, ...projectItems, ...themeItems];
  }, [projects, theme, setTheme, router, closePalette]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        (item.hint?.toLowerCase().includes(q) ?? false) ||
        item.keywords.toLowerCase().includes(q)
    );
  }, [items, query]);

  const safeActiveIndex =
    filteredItems.length === 0
      ? 0
      : Math.min(activeIndex, filteredItems.length - 1);

  const handleInputKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (filteredItems.length === 0) return;

    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filteredItems.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIndex(
        (prev) => (prev - 1 + filteredItems.length) % filteredItems.length
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      filteredItems[safeActiveIndex]?.onSelect();
    }
  };

  if (!open) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bảng lệnh nhanh"
      onClick={closePalette}
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-950/45 px-4 pt-[12vh]"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-modal w-full max-w-xl overflow-hidden rounded-2xl border border-gray-200 bg-white shadow-2xl"
      >
        <div className="flex items-center gap-2 border-b border-gray-200/80 px-4 py-3">
          <span className="text-base" aria-hidden="true">
            ⌘
          </span>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActiveIndex(0);
            }}
            onKeyDown={handleInputKeyDown}
            placeholder="Tìm trang, dự án hoặc chuyển giao diện..."
            className="w-full bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400"
          />
          <button
            type="button"
            onClick={closePalette}
            className="rounded-lg border border-gray-200 px-2 py-0.5 text-[11px] font-medium text-gray-500 hover:bg-gray-100"
          >
            Esc
          </button>
        </div>

        <div className="max-h-80 overflow-y-auto p-2">
          {loadingProjects && projects.length === 0 && (
            <p className="px-3 py-1.5 text-xs text-gray-500">
              Đang tải danh sách dự án...
            </p>
          )}

          {filteredItems.length === 0 ? (
            <p className="px-3 py-6 text-center text-sm text-gray-500">
              Không tìm thấy kết quả phù hợp.
            </p>
          ) : (
            <ul className="space-y-1">
              {filteredItems.map((item, idx) => {
                const isActive = idx === safeActiveIndex;
                const prevGroup = idx > 0 ? filteredItems[idx - 1].group : null;
                const showGroupHeader = item.group !== prevGroup;

                return (
                  <React.Fragment key={item.id}>
                    {showGroupHeader && (
                      <li className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-gray-500">
                        {item.group}
                      </li>
                    )}
                    <li>
                      <button
                        type="button"
                        onMouseEnter={() => setActiveIndex(idx)}
                        onClick={item.onSelect}
                        className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left text-sm transition-colors ${
                          isActive
                            ? "bg-indigo-600 text-white"
                            : "text-gray-800 hover:bg-slate-100/80"
                        }`}
                      >
                        <span className="truncate font-medium">
                          {item.label}
                        </span>
                        {item.hint && (
                          <span
                            className={`shrink-0 text-xs ${
                              isActive ? "text-indigo-100" : "text-gray-500"
                            }`}
                          >
                            {item.hint}
                          </span>
                        )}
                      </button>
                    </li>
                  </React.Fragment>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gray-200/80 px-4 py-2 text-[11px] text-gray-500">
          <span>Nhấn Ctrl + K mọi lúc để mở nhanh</span>
          <span>↑↓ Di chuyển • Enter Chọn • Esc Đóng</span>
        </div>
      </div>
    </div>
  );
};

export default CommandPalette;
