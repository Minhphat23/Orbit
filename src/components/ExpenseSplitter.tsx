"use client";

import React, { useEffect, useMemo, useState } from "react";
import { getDisplayName } from "@/lib/profile";
import {
  addExpense,
  deleteExpense,
  listExpenses,
  updateExpensePaidIds,
} from "@/lib/v4";
import type {
  ProjectExpense,
  ProjectMember,
  UserProfile,
} from "@/types/database";

export interface ExpenseSplitterProps {
  projectId: string;
  userId: string | null;
  members: ProjectMember[];
  profilesMap: Record<string, UserProfile>;
}

const vndFormatter = new Intl.NumberFormat("vi-VN");

function formatVnd(amount: number): string {
  return `${vndFormatter.format(amount)} ₫`;
}

export function ExpenseSplitter({
  projectId,
  userId,
  members,
  profilesMap,
}: ExpenseSplitterProps) {
  const [expenses, setExpenses] = useState<ProjectExpense[]>([]);
  const [loadedProjectId, setLoadedProjectId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [busyExpenseId, setBusyExpenseId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loading = loadedProjectId !== projectId;

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const data = await listExpenses(projectId);
        if (cancelled) return;
        setExpenses(data);
        setError(null);
      } catch (err) {
        if (cancelled) return;
        setError(
          err instanceof Error
            ? err.message
            : "Không thể tải danh sách chi tiêu nhóm."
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

  const memberCount = Math.max(members.length, 1);

  const totalSpend = useMemo(
    () => expenses.reduce((sum, item) => sum + item.amount, 0),
    [expenses]
  );

  const totalPerPerson = Math.ceil(totalSpend / memberCount);

  const memberById = useMemo(() => {
    const map = new Map<string, ProjectMember>();
    for (const member of members) {
      map.set(member.user_id, member);
    }
    return map;
  }, [members]);

  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId || submitting) return;

    const cleanTitle = title.trim();
    const parsedAmount = Math.round(Number(amountInput));

    if (!cleanTitle) {
      setError("Vui lòng nhập nội dung khoản chi.");
      return;
    }
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      setError("Vui lòng nhập số tiền hợp lệ lớn hơn 0.");
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      const created = await addExpense({
        project_id: projectId,
        payer_id: userId,
        title: cleanTitle,
        amount: parsedAmount,
      });
      setExpenses((prev) => [created, ...prev]);
      setTitle("");
      setAmountInput("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Không thể thêm khoản chi."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleTogglePaid = async (
    expense: ProjectExpense,
    memberId: string
  ) => {
    if (busyExpenseId) return;

    const alreadyPaid = expense.paid_by_ids.includes(memberId);
    const nextPaidIds = alreadyPaid
      ? expense.paid_by_ids.filter((id) => id !== memberId)
      : [...expense.paid_by_ids, memberId];

    const prevExpenses = expenses;
    setExpenses((prev) =>
      prev.map((item) =>
        item.id === expense.id ? { ...item, paid_by_ids: nextPaidIds } : item
      )
    );
    setBusyExpenseId(expense.id);
    setError(null);

    try {
      await updateExpensePaidIds(expense.id, nextPaidIds);
    } catch (err) {
      setExpenses(prevExpenses);
      setError(
        err instanceof Error
          ? err.message
          : "Không thể cập nhật trạng thái thanh toán."
      );
    } finally {
      setBusyExpenseId(null);
    }
  };

  const handleDelete = async (expenseId: string) => {
    if (busyExpenseId) return;

    const prevExpenses = expenses;
    setExpenses((prev) => prev.filter((item) => item.id !== expenseId));
    setBusyExpenseId(expenseId);
    setError(null);

    try {
      await deleteExpense(expenseId);
    } catch (err) {
      setExpenses(prevExpenses);
      setError(
        err instanceof Error ? err.message : "Không thể xoá khoản chi."
      );
    } finally {
      setBusyExpenseId(null);
    }
  };

  return (
    <section className="glass-surface rounded-2xl border border-slate-200/80 bg-white/80 p-4 shadow-sm sm:p-5">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            💸 Chia tiền quỹ nhóm
          </h3>
          <p className="text-xs text-slate-500">
            Ghi lại chi phí chung và đánh dấu thành viên đã đóng tiền.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3 py-1.5 text-xs">
            <span className="text-indigo-600">Tổng chi: </span>
            <span className="font-bold text-indigo-900">
              {formatVnd(totalSpend)}
            </span>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs">
            <span className="text-emerald-700">Chia đều / người: </span>
            <span className="font-bold text-emerald-900">
              {formatVnd(totalPerPerson)}
            </span>
          </div>
        </div>
      </div>

      <form
        onSubmit={(e) => void handleAddExpense(e)}
        className="mb-4 grid grid-cols-1 gap-2 sm:grid-cols-[1fr_160px_auto]"
      >
        <input
          type="text"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Khoản chi (vd: In báo cáo, trà sữa họp nhóm)"
          disabled={!userId || submitting}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:opacity-60"
        />
        <input
          type="number"
          min={1}
          step={1000}
          value={amountInput}
          onChange={(e) => setAmountInput(e.target.value)}
          placeholder="Số tiền (VNĐ)"
          disabled={!userId || submitting}
          className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-200 disabled:opacity-60"
        />
        <button
          type="submit"
          disabled={!userId || submitting}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {submitting ? "Đang thêm..." : "+ Thêm khoản"}
        </button>
      </form>

      {error && (
        <div className="mb-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-6 text-center text-sm text-slate-500">
          Đang tải danh sách chi tiêu...
        </div>
      ) : expenses.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-200 py-8 text-center text-sm text-slate-500">
          Chưa có khoản chi nào. Thêm khoản đầu tiên ở trên nhé!
        </div>
      ) : (
        <ul className="space-y-3">
          {expenses.map((expense) => {
            const perPerson = Math.ceil(expense.amount / memberCount);
            const payerName = getDisplayName(
              profilesMap[expense.payer_id],
              memberById.get(expense.payer_id)?.user_email
            );
            const isBusy = busyExpenseId === expense.id;

            return (
              <li
                key={expense.id}
                className="rounded-xl border border-slate-200 bg-white/75 p-3.5"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900">
                      {expense.title}
                    </h4>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Người chi:{" "}
                      <span className="font-medium text-slate-700">
                        {payerName}
                      </span>{" "}
                      • Tổng:{" "}
                      <span className="font-semibold text-slate-800">
                        {formatVnd(expense.amount)}
                      </span>{" "}
                      • Mỗi người:{" "}
                      <span className="font-semibold text-indigo-700">
                        {formatVnd(perPerson)}
                      </span>
                    </p>
                  </div>

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => void handleDelete(expense.id)}
                    aria-label={`Xoá ${expense.title}`}
                    className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-xs font-medium text-rose-700 transition hover:bg-rose-100 disabled:cursor-not-allowed disabled:opacity-60"
                  >
                    Xoá
                  </button>
                </div>

                <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-medium text-slate-500">
                    Đã trả ({expense.paid_by_ids.length}/{members.length}):
                  </span>
                  {members.map((member) => {
                    const hasPaid = expense.paid_by_ids.includes(
                      member.user_id
                    );
                    const memberName = getDisplayName(
                      profilesMap[member.user_id],
                      member.user_email
                    );

                    return (
                      <button
                        key={member.user_id}
                        type="button"
                        disabled={isBusy}
                        onClick={() =>
                          void handleTogglePaid(expense, member.user_id)
                        }
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition disabled:cursor-not-allowed disabled:opacity-60 ${
                          hasPaid
                            ? "border-emerald-300 bg-emerald-100 text-emerald-800 hover:bg-emerald-200"
                            : "border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200"
                        }`}
                      >
                        {hasPaid ? "✓ " : ""}
                        {memberName}
                      </button>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export default ExpenseSplitter;
