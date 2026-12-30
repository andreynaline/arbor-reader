import React, { useEffect, useMemo, useState } from 'react';
import { BarChart3, Check, Flame, Settings2, X } from 'lucide-react';
import type { Book } from '../types/library';
import { WEEKDAYS_SHORT } from '../lib/defaults';
import { clampDailyGoal, clampYearlyGoal } from '../lib/libraryUtils';
import { toDateKey } from '../lib/storage';
import { OliveGrowingBranch } from './OliveMotifs';

interface ReadingTimeWidgetProps {
  dailyGoalMin: number;
  siteHistory: Record<string, number>;
  books?: Book[];
  yearlyBookGoal?: number;
  onChangeDailyGoal: (mins: number) => void;
  onChangeYearlyGoal?: (count: number) => void;
}

const GOAL_PRESETS = [15, 30, 45, 60];
const YEARLY_PRESETS = [6, 12, 24, 36];

function computeStreak(history: Record<string, number>, now: Date): number {
  const MIN_SEC = 60;
  let streak = 0;
  // Start from today if read >= 1 min, else start from yesterday so active streaks don't drop mid-day
  const todaySec = Number(history[toDateKey(now)]) || 0;
  const startOffset = todaySec >= MIN_SEC ? 0 : 1;
  for (let i = startOffset; i < 3650; i++) {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
    const sec = Number(history[toDateKey(d)]) || 0;
    if (sec >= MIN_SEC) {
      streak++;
    } else {
      break;
    }
  }
  return streak;
}

export const ReadingTimeWidget: React.FC<ReadingTimeWidgetProps> = React.memo(({
  dailyGoalMin,
  siteHistory,
  books = [],
  yearlyBookGoal = 12,
  onChangeDailyGoal,
  onChangeYearlyGoal,
}) => {
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [customDaily, setCustomDaily] = useState(String(dailyGoalMin));
  const [customYearly, setCustomYearly] = useState(String(yearlyBookGoal));

  useEffect(() => {
    if (settingsOpen) {
      setCustomDaily(String(dailyGoalMin));
      setCustomYearly(String(yearlyBookGoal));
    }
  }, [settingsOpen, dailyGoalMin, yearlyBookGoal]);

  const now = new Date();
  const todayKey = toDateKey(now);
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth();
  const todayMins = Math.floor((Number(siteHistory[todayKey]) || 0) / 60);
  const goalPct = Math.min(100, Math.round((todayMins / Math.max(1, dailyGoalMin)) * 100));

  const streak = useMemo(() => computeStreak(siteHistory, new Date()), [siteHistory, todayKey]);

  const { finishedThisMonth, finishedThisYear } = useMemo(() => {
    let mCount = 0;
    let yCount = 0;
    books.forEach(b => {
      if ((Number(b.progress) || 0) < 100 || !b.finishedAt) return;
      const d = new Date(b.finishedAt);
      if (Number.isNaN(d.getTime())) return;
      if (d.getFullYear() === currentYear) {
        yCount++;
        if (d.getMonth() === currentMonth) mCount++;
      }
    });
    return { finishedThisMonth: mCount, finishedThisYear: yCount };
  }, [books, currentYear, currentMonth]);

  const yearlyPct = Math.min(
    100,
    Math.round((finishedThisYear / Math.max(1, yearlyBookGoal)) * 100)
  );

  const { weekDays, weekTotal, maxWeekMin } = useMemo(() => {
    const base = new Date();
    const days = Array.from({ length: 7 }, (_, i) => {
      const off = 6 - i;
      const d = new Date(base.getFullYear(), base.getMonth(), base.getDate() - off);
      const key = toDateKey(d);
      return {
        key,
        label: WEEKDAYS_SHORT[d.getDay()],
        mins: Math.floor((Number(siteHistory[key]) || 0) / 60),
        isToday: off === 0,
      };
    });
    return {
      weekDays: days,
      weekTotal: days.reduce((sum, d) => sum + d.mins, 0),
      maxWeekMin: Math.max(...days.map(d => d.mins), dailyGoalMin, 10),
    };
  }, [siteHistory, todayKey, dailyGoalMin]);

  // SVG Ring math
  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - goalPct / 100);

  const applyCustomDaily = () => {
    const parsed = clampDailyGoal(customDaily);
    if (parsed !== null) {
      onChangeDailyGoal(parsed);
      setCustomDaily(String(parsed));
    }
  };

  const applyCustomYearly = () => {
    if (!onChangeYearlyGoal) return;
    const parsed = clampYearlyGoal(customYearly);
    if (parsed !== null) {
      onChangeYearlyGoal(parsed);
      setCustomYearly(String(parsed));
    }
  };

  return (
    <div className="lib-card h-full min-h-[236px] p-4 sm:p-5 flex flex-col justify-between gap-3">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-serif-book text-[16px] font-bold tracking-[-0.01em] text-[var(--text)] m-0 inline-flex items-center gap-2 whitespace-nowrap">
          <BarChart3 className="w-4 h-4 text-[var(--text-muted)]" strokeWidth={1.75} />
          Время и цели
        </h2>
        <button
          type="button"
          onClick={() => setSettingsOpen(v => !v)}
          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-[9px] bg-[var(--surface-subtle)] hover:bg-[var(--accent-soft)] hover:text-[var(--accent)] text-[11px] font-semibold text-[var(--text-muted)] transition-colors cursor-pointer whitespace-nowrap"
          title="Настроить цели чтения"
        >
          {settingsOpen ? (
            <>
              <X className="w-3 h-3" />
              Закрыть
            </>
          ) : (
            <>
              <Settings2 className="w-3 h-3" />
              Цели
            </>
          )}
        </button>
      </div>

      {!settingsOpen ? (
        <>
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div className="relative w-[74px] h-[74px] sm:w-[78px] sm:h-[78px] shrink-0 flex items-center justify-center">
                <svg viewBox="0 0 84 84" className="w-full h-full -rotate-90" aria-hidden="true">
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke="var(--border-strong)"
                    strokeWidth="8.5"
                    strokeOpacity="0.65"
                  />
                  <circle
                    cx="42"
                    cy="42"
                    r={radius}
                    fill="none"
                    stroke={goalPct >= 100 ? 'var(--olive-fruit)' : 'var(--accent)'}
                    strokeWidth="7"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    strokeDashoffset={strokeDashoffset}
                    className="transition-[stroke-dashoffset,stroke] duration-300"
                  />
                </svg>
                <span
                  className="absolute text-[14px] sm:text-[15px] font-extrabold tabular-nums tracking-[-0.02em]"
                  style={{ color: goalPct >= 100 ? 'var(--olive-fruit)' : 'var(--text)' }}
                >
                  {goalPct}%
                </span>
              </div>

              <div className="min-w-0">
                <div className="text-[20px] sm:text-[21px] font-extrabold leading-none tabular-nums text-[var(--text)] whitespace-nowrap">
                  {todayMins}
                  <span className="text-[11.5px] font-semibold text-[var(--text-muted)] ml-1">мин</span>
                </div>
                <div className="text-[11px] text-[var(--text-muted)] mt-1 tabular-nums whitespace-nowrap">
                  из {dailyGoalMin} мин
                </div>
                <div className="text-[10.5px] font-semibold tabular-nums text-[var(--text-muted)] mt-1 whitespace-nowrap">
                  нед: {weekTotal} мин
                </div>
              </div>
            </div>

            {/* Living olive branch that grows leaves and golden olives with reading progress */}
            <OliveGrowingBranch
              dailyPct={goalPct}
              yearlyPct={yearlyPct}
              className="hidden sm:flex lg:flex"
            />
          </div>

          {/* Live 7-day bar chart */}
          <div className="grid grid-cols-7 gap-1.5 h-[50px] items-end pt-1">
            {weekDays.map(d => {
              const heightPct =
                d.mins > 0 ? Math.max(14, Math.round((d.mins / maxWeekMin) * 100)) : 5;
              return (
                <div
                  key={d.key}
                  className="flex flex-col items-center justify-end gap-1 h-full"
                  title={`${d.label}: ${d.mins} мин`}
                >
                  <div className="w-full max-w-[18px] flex-1 rounded-[5px] bg-[var(--surface-subtle)] flex items-end overflow-hidden">
                    <div
                      className="w-full rounded-[4px] transition-[height] duration-300"
                      style={{
                        height: `${heightPct}%`,
                        background: d.isToday
                          ? 'var(--accent)'
                          : d.mins > 0
                            ? 'color-mix(in srgb, var(--olive-leaf) 55%, transparent)'
                            : 'var(--border-strong)',
                        opacity: d.mins > 0 ? 1 : 0.4,
                      }}
                    />
                  </div>
                  <span
                    className={`text-[9.5px] font-bold leading-none ${
                      d.isToday ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
                    }`}
                  >
                    {d.label}
                  </span>
                </div>
              );
            })}
          </div>

          {/* Quiet hairline summary: streak + monthly/yearly books + yearly goal bar */}
          <div className="pt-2.5 border-t border-[var(--border)] flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-[11px] flex-wrap">
              <span className="inline-flex items-center gap-1 font-semibold text-[var(--text)] tabular-nums">
                <Flame
                  className={`w-3.5 h-3.5 shrink-0 ${
                    streak > 0 ? 'text-[var(--olive-fruit)]' : 'text-[var(--text-muted)] opacity-50'
                  }`}
                />
                {streak > 0 ? `Серия: ${streak} дн.` : 'Серия не начата'}
              </span>
              <span className="text-[var(--text-muted)] tabular-nums">
                Мес: <strong className="text-[var(--text)] font-semibold">{finishedThisMonth}</strong>
                <span className="mx-1.5" aria-hidden="true">·</span>
                Год:{' '}
                <strong className="text-[var(--text)] font-semibold">
                  {finishedThisYear}/{yearlyBookGoal}
                </strong>
              </span>
            </div>
            <div className="h-1.5 rounded-full bg-[var(--surface-subtle)] overflow-hidden">
              <div
                className="h-full rounded-full transition-[width] duration-300"
                style={{
                  width: `${yearlyPct}%`,
                  background: yearlyPct >= 100 ? 'var(--success)' : 'var(--accent)',
                }}
              />
            </div>
          </div>
        </>
      ) : (
        <div className="flex flex-col justify-center gap-3 animate-page-enter">
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="custom-daily-goal"
              className="text-[11.5px] font-semibold text-[var(--text-muted)]"
            >
              Дневная цель (минут):
            </label>
            <div className="grid grid-cols-4 gap-1.5">
              {GOAL_PRESETS.map(g => (
                <button
                  key={g}
                  type="button"
                  onClick={() => {
                    onChangeDailyGoal(g);
                    setCustomDaily(String(g));
                  }}
                  className={`py-1.5 rounded-[10px] text-[12px] font-bold tabular-nums border transition-colors cursor-pointer ${
                    dailyGoalMin === g
                      ? 'bg-[var(--accent)] text-[var(--accent-fg)] border-[var(--accent)]'
                      : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
                  }`}
                >
                  {g} м
                </button>
              ))}
            </div>
            <form
              onSubmit={e => {
                e.preventDefault();
                applyCustomDaily();
              }}
              className="flex items-center gap-1.5 mt-0.5"
            >
              <input
                id="custom-daily-goal"
                type="number"
                min={1}
                max={720}
                inputMode="numeric"
                value={customDaily}
                onChange={e => setCustomDaily(e.target.value)}
                placeholder="Своё время (мин)"
                className="lib-input flex-1 min-w-0 px-2.5 py-1.5 text-[12px] tabular-nums"
              />
              <button
                type="submit"
                aria-label="Сохранить дневную цель"
                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-[9px] bg-[var(--accent)] text-[var(--accent-fg)] text-[11.5px] font-semibold hover:bg-[var(--accent-hover)] cursor-pointer shrink-0"
              >
                <Check className="w-3.5 h-3.5" />
                ОК
              </button>
            </form>
          </div>

          {onChangeYearlyGoal && (
            <div className="flex flex-col gap-1.5">
              <label
                htmlFor="custom-yearly-goal"
                className="text-[11.5px] font-semibold text-[var(--text-muted)]"
              >
                Годовая цель (книг):
              </label>
              <div className="grid grid-cols-4 gap-1.5">
                {YEARLY_PRESETS.map(g => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => {
                      onChangeYearlyGoal(g);
                      setCustomYearly(String(g));
                    }}
                    className={`py-1.5 rounded-[10px] text-[12px] font-bold tabular-nums border transition-colors cursor-pointer ${
                      yearlyBookGoal === g
                        ? 'bg-[var(--success)] text-[var(--accent-fg)] border-[var(--success)]'
                        : 'bg-[var(--surface-subtle)] text-[var(--text)] border-[var(--border)] hover:bg-[var(--surface-hover)]'
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
              <form
                onSubmit={e => {
                  e.preventDefault();
                  applyCustomYearly();
                }}
                className="flex items-center gap-1.5 mt-0.5"
              >
                <input
                  id="custom-yearly-goal"
                  type="number"
                  min={1}
                  max={500}
                  inputMode="numeric"
                  value={customYearly}
                  onChange={e => setCustomYearly(e.target.value)}
                  placeholder="Своё число книг"
                  className="lib-input flex-1 min-w-0 px-2.5 py-1.5 text-[12px] tabular-nums"
                />
                <button
                  type="submit"
                  aria-label="Сохранить годовую цель"
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-[9px] bg-[var(--success)] text-[var(--accent-fg)] text-[11.5px] font-semibold hover:opacity-90 cursor-pointer shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  ОК
                </button>
              </form>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              applyCustomDaily();
              applyCustomYearly();
              setSettingsOpen(false);
            }}
            className="w-full py-1.5 rounded-[10px] bg-[var(--surface-subtle)] hover:bg-[var(--surface-hover)] border border-[var(--border)] text-[12px] font-semibold text-[var(--text)] cursor-pointer transition-colors"
          >
            Готово
          </button>
        </div>
      )}
    </div>
  );
});
