"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getDisplayName } from "@/lib/profile";
import { listAvailability, saveMyAvailability } from "@/lib/v4";
import type {
  AvailabilitySlotRow,
  ProjectMember,
  UserProfile,
} from "@/types/database";

export interface AvailabilityGridProps {
  projectId: string;
  userId: string | null;
  members: ProjectMember[];
  profilesMap: Record<string, UserProfile>;
}

const DAYS = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] as const;
const SESSIONS = ["Sáng", "Chiều", "Tối"] as const;

export function AvailabilityGrid({
  projectId,
  userId,
  members,
  profilesMap,
}: AvailabilityGridProps) {
  const [rows, setRows] = useState<AvailabilitySlotRow[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [savingSlot, setSavingSlot] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loading = loadedProjectId !== projectId;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const data = await listAvailability(projectId);
        if (cancelled) return;
        setRows(data);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải lịch rảnh của nhóm."
        );
      } finally {
        if (!cancelled) {
          setLoadedProjectId(projectId);
        }
      }
    };

    void load();

    return () => {
      cancelled = true;
    };
  }, [projectId]);

  const totalMembers = Math.max(members.length, 1);

  const memberById = useMemo(() => {
    const map = new Map<string, ProjectMember>();
    for (const member of members) {
      map.set(member.user_id, member);
    }
    return map;
  }, [members]);

  const mySlots = useMemo(() => {
    if (!userId) return [];
    return rows.find((r) => r.user_id === userId)?.slots ?? [];
  }, [rows, userId]);

  const slotStats = useMemo(() => {
    const map = new Map<string, { count: number; names: string[] }>();
    let bestCount = 0;

    for (const day of DAYS) {
      for (const session of SESSIONS) {
        const key = `${day}-${session}`;
        const freeRows = rows.filter(
          (row) =>
            (members.length === 0 || memberById.has(row.user_id)) &&
            row.slots.includes(key)
        );
        const names = freeRows.map((row) =>
          getDisplayName(
            profilesMap[row.user_id],
            memberById.get(row.user_id)?.user_email
          )
        );
        const count = freeRows.length;
        if (count > bestCount) bestCount = count;
        map.set(key, { count, names });
      }
    }

    const bestSlots: string[] = [];
    if (bestCount > 0) {
      for (const day of DAYS) {
        for (const session of SESSIONS) {
          const key = `${day}-${session}`;
          if ((map.get(key)?.count ?? 0) === bestCount) {
            bestSlots.push(`${day} ${session}`);
          }
        }
      }
    }

    return { map, bestCount, bestSlots };
  }, [rows, members.length, memberById, profilesMap]);

  const handleToggleSlot = async (slotKey: string) => {
    if (!userId || savingSlot) return;

    const prevRows = rows;
    const isSelected = mySlots.includes(slotKey);
    const nextSlots = isSelected
      ? mySlots.filter((s) => s !== slotKey)
      : [...mySlots, slotKey];

    const now = new Date().toISOString();
    const hasMyRow = rows.some((r) => r.user_id === userId);
    const optimisticRows = hasMyRow
      ? rows.map((r) =>
          r.user_id === userId ? { ...r, slots: nextSlots, updated_at: now } : r
        )
      : [
          ...rows,
          { project_id: projectId, user_id: userId, slots: nextSlots, updated_at: now },
        ];

    setRows(optimisticRows);
    setSavingSlot(slotKey);
    setError(null);

    try {
      await saveMyAvailability(projectId, userId, nextSlots);
    } catch (err) {
      setRows(prevRows);
      setError(
        err instanceof Error
          ? err.message
          : "Không thể lưu lịch rảnh. Vui lòng thử lại."
      );
    } finally {
      setSavingSlot(null);
    }
  };

  const getCellStyle = (count: number, isMine: boolean) => {
    const isBest =
      slotStats.bestCount > 0 &&
      (count === totalMembers || count === slotStats.bestCount);

    let colorClass =
      "border-slate-200 bg-slate-50/80 text-slate-500 hover:bg-slate-100";

    if (isBest && count > 0) {
      colorClass =
        count >= totalMembers
          ? "border-emerald-500 bg-emerald-500 text-white shadow-sm hover:bg-emerald-600"
          : "border-emerald-400 bg-emerald-100 text-emerald-900 hover:bg-emerald-200";
    } else if (count > 0) {
      const ratio = count / totalMembers;
      colorClass =
        ratio >= 0.5
          ? "border-indigo-300 bg-indigo-100 text-indigo-900 hover:bg-indigo-200"
          : "border-sky-300 bg-sky-100 text-sky-900 hover:bg-sky-200";
    }

    const mineRing = isMine
      ? "ring-2 ring-indigo-600 ring-offset-1"
      : "";

    return `${colorClass} ${mineRing}`;
  };

  const bestSummaryText =
    slotStats.bestSlots.length > 0
      ? `${slotStats.bestSlots.slice(0, 3).join(", ")}${
          slotStats.bestSlots.length > 3
            ? ` (+${slotStats.bestSlots.length - 3} khung khác)`
            : ""
        } (${slotStats.bestCount}/${totalMembers})`
      : "Chưa có thành viên nào chọn";

  return (
    <section className="glass-surface rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Lịch rảnh chung của nhóm
          </h3>
          <p className="text-xs text-slate-500">
            Nhấn vào từng ô để đánh dấu hoặc bỏ chọn khung giờ bạn rảnh.
          </p>
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-medium text-emerald-800">
          <span>✨</span>
          <span>Khung giờ rảnh chung tốt nhất: {bestSummaryText}</span>
        </div>
      </div>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-8 text-center text-sm text-slate-500">
          Đang tải lịch rảnh...
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] border-separate border-spacing-1.5 text-center">
            <thead>
              <tr>
                <th className="w-20 px-2 py-1.5 text-left text-xs font-semibold text-slate-500">
                  Buổi
                </th>
                {DAYS.map((day) => (
                  <th
                    key={day}
                    className="px-1 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    {day}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {SESSIONS.map((session) => (
                <tr key={session}>
                  <td className="px-2 py-1 text-left text-xs font-semibold text-slate-700">
                    {session}
                  </td>
                  {DAYS.map((day) => {
                    const slotKey = `${day}-${session}`;
                    const stat = slotStats.map.get(slotKey) ?? {
                      count: 0,
                      names: [],
                    };
                    const isMine = mySlots.includes(slotKey);
                    const isSaving = savingSlot === slotKey;
                    const tooltip =
                      stat.names.length > 0
                        ? `Rảnh (${stat.count}/${totalMembers}): ${stat.names.join(", ")}`
                        : "Chưa có ai rảnh";

                    return (
                      <td key={slotKey}>
                        <button
                          type="button"
                          disabled={!userId || Boolean(savingSlot)}
                          onClick={() => void handleToggleSlot(slotKey)}
                          title={tooltip}
                          className={`flex w-full flex-col items-center justify-center rounded-xl border px-2 py-2.5 text-xs font-semibold transition ${getCellStyle(
                            stat.count,
                            isMine
                          )} disabled:cursor-not-allowed disabled:opacity-70`}
                        >
                          <span>
                            {isSaving ? "..." : `${stat.count}/${totalMembers}`}
                          </span>
                          <span className="mt-0.5 text-[10px] font-medium opacity-85">
                            {isMine ? "✓ Bạn" : "\u00A0"}
                          </span>
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="mt-3 flex flex-wrap items-center gap-3 text-[11px] text-slate-500">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-slate-200 bg-slate-50" />
          Chưa có người rảnh
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-sky-300 bg-sky-100" />
          Một vài thành viên
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-indigo-300 bg-indigo-100" />
          Đa số thành viên
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-emerald-500 bg-emerald-500" />
          Đông đủ / Tốt nhất
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-3 w-3 rounded border border-indigo-600 ring-1 ring-indigo-600" />
          Lịch của bạn
        </span>
      </div>
    </section>
  );
}

export default AvailabilityGrid;
