/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  StandardCapacityBenchmarkData,
  StandardCapacityDayRecord,
  StandardCapacityLineDay,
} from '../types/oec';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import { formatMonthShort } from '../utils/dateHelper';
import { ALL_2026_PERIOD_KEYS } from '../utils/standardBenchmarkBuilder';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Edit3,
  Gauge,
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface StandardCapacitySummarySectionProps {
  benchmarksByPeriod: Record<string, StandardCapacityBenchmarkData>;
  onUpdatePeriodBenchmark: (periodKey: string, newData: StandardCapacityBenchmarkData) => void;
  isEditMode?: boolean;
  activePeriodKey: string;
  globalMonthIsAll?: boolean;
  onSelectPeriod?: (periodKey: string) => void;
  defaultShowTable?: boolean;
}

type EditableFieldKey = keyof StandardCapacityLineDay;

interface PeriodAggregatedSummary {
  periodKey: string;
  n: number;
  // Line A
  aMpStdAvg: number;
  aMpActAvg: number;
  aMpDiffAvg: number;
  aOutTgtSum: number;
  aOutActSum: number;
  aOutGapSum: number;
  aOutTgtAvg: number;
  aOutActAvg: number;
  aOutGapAvg: number;
  aWtSum: number;
  aWtAvg: number;
  aUphTgtAvg: number;
  aUphActDailyAvg: number;
  aUphDiffAvg: number;
  aUphWeighted: number;
  aEffPct: number;
  aUphEffPct: number;
  aOutPassDays: number;
  aUphPassDays: number;
  aUpphStd: number;
  aUpphAct: number;
  aActiveDays: number;
  // Line B
  bMpStdAvg: number;
  bMpActAvg: number;
  bMpDiffAvg: number;
  bOutTgtSum: number;
  bOutActSum: number;
  bOutGapSum: number;
  bOutTgtAvg: number;
  bOutActAvg: number;
  bOutGapAvg: number;
  bWtSum: number;
  bWtAvg: number;
  bUphTgtAvg: number;
  bUphActDailyAvg: number;
  bUphDiffAvg: number;
  bUphWeighted: number;
  bEffPct: number;
  bUphEffPct: number;
  bOutPassDays: number;
  bUphPassDays: number;
  bUpphStd: number;
  bUpphAct: number;
  bActiveDays: number;
  // Combined
  cMpStdAvg: number;
  cMpActAvg: number;
  cMpDiffAvg: number;
  cOutTgtSum: number;
  cOutActSum: number;
  cOutGapSum: number;
  cOutTgtAvg: number;
  cOutActAvg: number;
  cOutGapAvg: number;
  cWtSum: number;
  cWtAvg: number;
  cEffPct: number;
  cWeightedUphAct: number;
  cWeightedUphTgt: number;
  cUpphStd: number;
  cUpphAct: number;
  dayPoints: Array<
    StandardCapacityDayRecord & {
      sumAct: number;
      sumTgt: number;
      sumGap: number;
      pct: number;
      aPct: number;
      bPct: number;
    }
  >;
  peakDay: StandardCapacityDayRecord & {
    sumAct: number;
    sumTgt: number;
    pct: number;
  };
  lowDay: StandardCapacityDayRecord & {
    sumAct: number;
    sumTgt: number;
    pct: number;
  };
}

function computeBenchmarkSummary(
  periodKey: string,
  benchmark: StandardCapacityBenchmarkData | undefined
): PeriodAggregatedSummary | null {
  const days = benchmark?.days || [];
  const n = days.length;
  if (n === 0) return null;

  const sum = (fn: (d: StandardCapacityDayRecord) => number) =>
    days.reduce((acc, d) => acc + fn(d), 0);

  // Line A operating days (where Line A had plan, output, or hours)
  const aOpDays = days.filter(
    d => d.lineA.outputAct > 0 || d.lineA.workTime > 0 || d.lineA.outputTarget > 0
  );
  const aN = aOpDays.length || n;
  const aMpStdAvg =
    aOpDays.length > 0
      ? aOpDays.reduce((s, d) => s + d.lineA.manpowerStd, 0) / aOpDays.length
      : 0;
  const aMpActDays = days.filter(d => d.lineA.manpowerAct > 0);
  const aMpActAvg =
    aMpActDays.length > 0
      ? aMpActDays.reduce((s, d) => s + d.lineA.manpowerAct, 0) / aMpActDays.length
      : 0;
  const aMpDiffAvg = aMpStdAvg - aMpActAvg;

  const aOutTgtSum = sum(d => d.lineA.outputTarget);
  const aOutActSum = sum(d => d.lineA.outputAct);
  const aOutGapSum = aOutActSum - aOutTgtSum;
  const aOutTgtAvg = aOutTgtSum / aN;
  const aOutActAvg = aOutActSum / aN;
  const aOutGapAvg = aOutGapSum / aN;
  const aWtSum = sum(d => d.lineA.workTime);
  const aWtAvg = aWtSum / aN;

  const aUphActiveDays = days.filter(d => d.lineA.uphAct > 0);
  const aUphTgtAvg =
    aOpDays.length > 0
      ? aOpDays.reduce((s, d) => s + d.lineA.uphTarget, 0) / aOpDays.length
      : sum(d => d.lineA.uphTarget) / n;
  const aUphActDailyAvg =
    aUphActiveDays.length > 0
      ? aUphActiveDays.reduce((s, d) => s + d.lineA.uphAct, 0) / aUphActiveDays.length
      : 0;
  const aUphDiffAvg =
    aUphActiveDays.length > 0
      ? aUphActiveDays.reduce((s, d) => s + d.lineA.uphDiff, 0) / aUphActiveDays.length
      : 0;
  const aUphWeighted = aWtSum > 0 ? aOutActSum / aWtSum : 0;
  const aEffPct = aOutTgtSum > 0 ? (aOutActSum / aOutTgtSum) * 100 : 0;
  const aUphEffPct = aUphTgtAvg > 0 ? (aUphActDailyAvg / aUphTgtAvg) * 100 : 0;
  const aOutPassDays = aOpDays.filter(
    d => d.lineA.outputTarget > 0 && d.lineA.outputAct >= d.lineA.outputTarget
  ).length;
  const aUphPassDays = aUphActiveDays.filter(d => d.lineA.uphAct >= d.lineA.uphTarget).length;
  const aUpphStd = aMpStdAvg > 0 ? aOutTgtAvg / aMpStdAvg : 0;
  const aUpphAct = aMpActAvg > 0 ? aOutActAvg / aMpActAvg : 0;

  // Line B operating days
  const bOpDays = days.filter(
    d => d.lineB.outputAct > 0 || d.lineB.workTime > 0 || d.lineB.outputTarget > 0
  );
  const bN = bOpDays.length || n;
  const bMpStdAvg =
    bOpDays.length > 0
      ? bOpDays.reduce((s, d) => s + d.lineB.manpowerStd, 0) / bOpDays.length
      : 0;
  const bMpActDays = days.filter(d => d.lineB.manpowerAct > 0);
  const bMpActAvg =
    bMpActDays.length > 0
      ? bMpActDays.reduce((s, d) => s + d.lineB.manpowerAct, 0) / bMpActDays.length
      : 0;
  const bMpDiffAvg = bMpStdAvg - bMpActAvg;

  const bOutTgtSum = sum(d => d.lineB.outputTarget);
  const bOutActSum = sum(d => d.lineB.outputAct);
  const bOutGapSum = bOutActSum - bOutTgtSum;
  const bOutTgtAvg = bOutTgtSum / bN;
  const bOutActAvg = bOutActSum / bN;
  const bOutGapAvg = bOutGapSum / bN;
  const bWtSum = sum(d => d.lineB.workTime);
  const bWtAvg = bWtSum / bN;

  const bUphActiveDays = days.filter(d => d.lineB.uphAct > 0);
  const bUphTgtAvg =
    bOpDays.length > 0
      ? bOpDays.reduce((s, d) => s + d.lineB.uphTarget, 0) / bOpDays.length
      : sum(d => d.lineB.uphTarget) / n;
  const bUphActDailyAvg =
    bUphActiveDays.length > 0
      ? bUphActiveDays.reduce((s, d) => s + d.lineB.uphAct, 0) / bUphActiveDays.length
      : 0;
  const bUphDiffAvg =
    bUphActiveDays.length > 0
      ? bUphActiveDays.reduce((s, d) => s + d.lineB.uphDiff, 0) / bUphActiveDays.length
      : 0;
  const bUphWeighted = bWtSum > 0 ? bOutActSum / bWtSum : 0;
  const bEffPct = bOutTgtSum > 0 ? (bOutActSum / bOutTgtSum) * 100 : 0;
  const bUphEffPct = bUphTgtAvg > 0 ? (bUphActDailyAvg / bUphTgtAvg) * 100 : 0;
  const bOutPassDays = bOpDays.filter(
    d => d.lineB.outputTarget > 0 && d.lineB.outputAct >= d.lineB.outputTarget
  ).length;
  const bUphPassDays = bUphActiveDays.filter(d => d.lineB.uphAct >= d.lineB.uphTarget).length;
  const bUpphStd = bMpStdAvg > 0 ? bOutTgtAvg / bMpStdAvg : 0;
  const bUpphAct = bMpActAvg > 0 ? bOutActAvg / bMpActAvg : 0;

  // Combined Factory aggregates across all `n` active plant days
  const cMpStdAvg = sum(d => d.lineA.manpowerStd + d.lineB.manpowerStd) / n;
  const cMpActAvg = sum(d => d.lineA.manpowerAct + d.lineB.manpowerAct) / n;
  const cMpDiffAvg = cMpStdAvg - cMpActAvg;
  const cOutTgtSum = aOutTgtSum + bOutTgtSum;
  const cOutActSum = aOutActSum + bOutActSum;
  const cOutGapSum = cOutActSum - cOutTgtSum;
  const cOutTgtAvg = cOutTgtSum / n;
  const cOutActAvg = cOutActSum / n;
  const cOutGapAvg = cOutGapSum / n;
  const cWtSum = aWtSum + bWtSum;
  const cWtAvg = cWtSum / n;
  const cEffPct = cOutTgtSum > 0 ? (cOutActSum / cOutTgtSum) * 100 : 0;
  const cWeightedUphAct = cWtSum > 0 ? cOutActSum / cWtSum : 0;
  const cWeightedUphTgt = cWtSum > 0 ? cOutTgtSum / cWtSum : 0;
  const cUpphStd = cMpStdAvg > 0 ? cOutTgtAvg / cMpStdAvg : 0;
  const cUpphAct = cMpActAvg > 0 ? cOutActAvg / cMpActAvg : 0;

  const dayPoints = days.map(d => {
    const aAct = d.lineA.outputAct;
    const bAct = d.lineB.outputAct;
    const aTgt = d.lineA.outputTarget;
    const bTgt = d.lineB.outputTarget;
    const sumAct = aAct + bAct;
    const sumTgt = aTgt + bTgt;
    const pct = sumTgt > 0 ? (sumAct / sumTgt) * 100 : sumAct > 0 ? 100 : 0;
    const aPct = aTgt > 0 ? (aAct / aTgt) * 100 : aAct > 0 ? 100 : 0;
    const bPct = bTgt > 0 ? (bAct / bTgt) * 100 : bAct > 0 ? 100 : 0;
    return {
      ...d,
      sumAct,
      sumTgt,
      sumGap: sumAct - sumTgt,
      pct,
      aPct,
      bPct,
    };
  });

  const nonZeroPoints = dayPoints.filter(d => d.sumAct > 0);
  const peakDay =
    nonZeroPoints.length > 0
      ? nonZeroPoints.reduce((best, r) => (r.sumAct > best.sumAct ? r : best), nonZeroPoints[0])
      : dayPoints[0];
  const lowDay =
    nonZeroPoints.length > 0
      ? nonZeroPoints.reduce((worst, r) => (r.sumAct < worst.sumAct ? r : worst), nonZeroPoints[0])
      : dayPoints[0];

  return {
    periodKey,
    n,
    aMpStdAvg,
    aMpActAvg,
    aMpDiffAvg,
    aOutTgtSum,
    aOutActSum,
    aOutGapSum,
    aOutTgtAvg,
    aOutActAvg,
    aOutGapAvg,
    aWtSum,
    aWtAvg,
    aUphTgtAvg,
    aUphActDailyAvg,
    aUphDiffAvg,
    aUphWeighted,
    aEffPct,
    aUphEffPct,
    aOutPassDays,
    aUphPassDays,
    aUpphStd,
    aUpphAct,
    aActiveDays: aN,
    bMpStdAvg,
    bMpActAvg,
    bMpDiffAvg,
    bOutTgtSum,
    bOutActSum,
    bOutGapSum,
    bOutTgtAvg,
    bOutActAvg,
    bOutGapAvg,
    bWtSum,
    bWtAvg,
    bUphTgtAvg,
    bUphActDailyAvg,
    bUphDiffAvg,
    bUphWeighted,
    bEffPct,
    bUphEffPct,
    bOutPassDays,
    bUphPassDays,
    bUpphStd,
    bUpphAct,
    bActiveDays: bN,
    cMpStdAvg,
    cMpActAvg,
    cMpDiffAvg,
    cOutTgtSum,
    cOutActSum,
    cOutGapSum,
    cOutTgtAvg,
    cOutActAvg,
    cOutGapAvg,
    cWtSum,
    cWtAvg,
    cEffPct,
    cWeightedUphAct,
    cWeightedUphTgt,
    cUpphStd,
    cUpphAct,
    dayPoints,
    peakDay,
    lowDay,
  };
}

export const StandardCapacitySummarySection: React.FC<StandardCapacitySummarySectionProps> = ({
  benchmarksByPeriod,
  onUpdatePeriodBenchmark,
  isEditMode = false,
  activePeriodKey,
  globalMonthIsAll = false,
  onSelectPeriod,
  defaultShowTable = true,
}) => {
  const { language, t } = useAppPreferences();
  const [selectedViewPeriod, setSelectedViewPeriod] = useState<string>(
    globalMonthIsAll ? 'all-12' : activePeriodKey || '2026-12'
  );
  const [scopeLine, setScopeLine] = useState<'all' | 'lineA' | 'lineB'>('all');
  const [showTable, setShowTable] = useState<boolean>(defaultShowTable);
  const [selectedDayIdx, setSelectedDayIdx] = useState<number>(0);
  const [copied, setCopied] = useState<boolean>(false);

  const [editingCell, setEditingCell] = useState<{
    dayIdx: number;
    line: 'lineA' | 'lineB';
    field: EditableFieldKey;
    val: string;
  } | null>(null);

  // Sync automatically whenever user changes top global Month filter
  useEffect(() => {
    setSelectedViewPeriod(globalMonthIsAll ? 'all-12' : activePeriodKey || '2026-12');
    setEditingCell(null);
  }, [activePeriodKey, globalMonthIsAll]);

  // Precompute summaries across all 12 months
  const monthlySummaries = useMemo(() => {
    return ALL_2026_PERIOD_KEYS.map(pKey => ({
      periodKey: pKey,
      benchmark: benchmarksByPeriod[pKey],
      summary: computeBenchmarkSummary(pKey, benchmarksByPeriod[pKey]),
    }));
  }, [benchmarksByPeriod]);

  // 12-Month Rollup YTD Totals & Averages
  const ytdRollup = useMemo(() => {
    const valid = monthlySummaries.filter(
      (
        m
      ): m is {
        periodKey: (typeof ALL_2026_PERIOD_KEYS)[number];
        benchmark: StandardCapacityBenchmarkData;
        summary: PeriodAggregatedSummary;
      } => m.summary !== null
    );
    const monthsCount = valid.length || 1;
    const totalDays = valid.reduce((s, m) => s + m.summary.n, 0) || 1;

    const aOutTgtSum = valid.reduce((s, m) => s + m.summary.aOutTgtSum, 0);
    const aOutActSum = valid.reduce((s, m) => s + m.summary.aOutActSum, 0);
    const aOutGapSum = aOutActSum - aOutTgtSum;
    const aWtSum = valid.reduce((s, m) => s + m.summary.aWtSum, 0);
    const aUphWeighted = aWtSum > 0 ? aOutActSum / aWtSum : 0;
    const aEffPct = aOutTgtSum > 0 ? (aOutActSum / aOutTgtSum) * 100 : 0;

    const bOutTgtSum = valid.reduce((s, m) => s + m.summary.bOutTgtSum, 0);
    const bOutActSum = valid.reduce((s, m) => s + m.summary.bOutActSum, 0);
    const bOutGapSum = bOutActSum - bOutTgtSum;
    const bWtSum = valid.reduce((s, m) => s + m.summary.bWtSum, 0);
    const bUphWeighted = bWtSum > 0 ? bOutActSum / bWtSum : 0;
    const bEffPct = bOutTgtSum > 0 ? (bOutActSum / bOutTgtSum) * 100 : 0;

    const cOutTgtSum = aOutTgtSum + bOutTgtSum;
    const cOutActSum = aOutActSum + bOutActSum;
    const cOutGapSum = cOutActSum - cOutTgtSum;
    const cWtSum = aWtSum + bWtSum;
    const cEffPct = cOutTgtSum > 0 ? (cOutActSum / cOutTgtSum) * 100 : 0;

    const aMpStdAvg = valid.reduce((s, m) => s + m.summary.aMpStdAvg, 0) / monthsCount;
    const aMpActAvg = valid.reduce((s, m) => s + m.summary.aMpActAvg, 0) / monthsCount;
    const bMpStdAvg = valid.reduce((s, m) => s + m.summary.bMpStdAvg, 0) / monthsCount;
    const bMpActAvg = valid.reduce((s, m) => s + m.summary.bMpActAvg, 0) / monthsCount;

    const bestMonth =
      valid.length > 0
        ? valid.reduce((best, r) => (r.summary.cOutActSum > best.summary.cOutActSum ? r : best), valid[0])
        : null;
    const lowMonth =
      valid.length > 0
        ? valid.reduce((worst, r) => (r.summary.cOutActSum < worst.summary.cOutActSum ? r : worst), valid[0])
        : null;

    return {
      monthsCount,
      totalDays,
      valid,
      aOutTgtSum,
      aOutActSum,
      aOutGapSum,
      aMonthAvgAct: aOutActSum / monthsCount,
      aDayAvgAct: aOutActSum / totalDays,
      aWtSum,
      aUphWeighted,
      aEffPct,
      aMpStdAvg,
      aMpActAvg,
      bOutTgtSum,
      bOutActSum,
      bOutGapSum,
      bMonthAvgAct: bOutActSum / monthsCount,
      bDayAvgAct: bOutActSum / totalDays,
      bWtSum,
      bUphWeighted,
      bEffPct,
      bMpStdAvg,
      bMpActAvg,
      cOutTgtSum,
      cOutActSum,
      cOutGapSum,
      cMonthAvgAct: cOutActSum / monthsCount,
      cDayAvgAct: cOutActSum / totalDays,
      cWtSum,
      cWeightedUphAct: cWtSum > 0 ? cOutActSum / cWtSum : 0,
      cEffPct,
      cMpStdAvg: aMpStdAvg + bMpStdAvg,
      cMpActAvg: aMpActAvg + bMpActAvg,
      bestMonth,
      lowMonth,
    };
  }, [monthlySummaries]);

  const currentPeriodData =
    selectedViewPeriod !== 'all-12' ? benchmarksByPeriod[selectedViewPeriod] : undefined;
  const summary = useMemo(
    () =>
      selectedViewPeriod !== 'all-12'
        ? computeBenchmarkSummary(selectedViewPeriod, currentPeriodData)
        : null,
    [selectedViewPeriod, currentPeriodData]
  );

  // Reset selectedDayIdx to latest day of selected month when switching month
  useEffect(() => {
    if (summary && summary.dayPoints.length > 0) {
      setSelectedDayIdx(summary.dayPoints.length - 1);
    }
  }, [selectedViewPeriod, summary?.dayPoints.length]);

  const handleSaveCell = () => {
    if (!editingCell || !currentPeriodData) return;
    const parsed = Number(editingCell.val.trim());
    if (isNaN(parsed)) {
      setEditingCell(null);
      return;
    }
    const nextDays = currentPeriodData.days.map((d, idx) => {
      if (idx !== editingCell.dayIdx) return d;
      const updatedLine = {
        ...d[editingCell.line],
        [editingCell.field]: parsed,
      };
      if (editingCell.field === 'uphAct' || editingCell.field === 'uphTarget') {
        updatedLine.uphDiff = updatedLine.uphAct - updatedLine.uphTarget;
      }
      return {
        ...d,
        [editingCell.line]: updatedLine,
      };
    });
    onUpdatePeriodBenchmark(currentPeriodData.period, {
      ...currentPeriodData,
      days: nextDays,
      updatedAt: new Date().toISOString(),
    });
    setEditingCell(null);
  };

  const handleCopySummary = async () => {
    let text = '';
    if (selectedViewPeriod === 'all-12') {
      text = [
        `[HTC Ref(泰国冰箱) · ${t('สรุปเปรียบเทียบมาตรฐาน 12 เดือน (ม.ค.–ธ.ค. 2026)', '12-Month Standard Efficiency Summary (Jan–Dec 2026)', '全年12个月标准效率汇总 (2026年1–12月)')}]`,
        `• ${t('ผลผลิตรวมทั้งปี 12 เดือน', '12-Month YTD Output', '全年累计总产出')}: ${ytdRollup.cOutActSum.toLocaleString()} / ${ytdRollup.cOutTgtSum.toLocaleString()} ${t('ตัว', 'pcs', '台')} (${ytdRollup.cEffPct.toFixed(1)}%) · ${t('เฉลี่ย/เดือน', 'Avg/mo', '月均')} ${Math.round(ytdRollup.cMonthAvgAct).toLocaleString()} · ${t('เฉลี่ย/วัน', 'Avg/day', '日均')} ${Math.round(ytdRollup.cDayAvgAct).toLocaleString()}`,
        `• Line A: ${ytdRollup.aOutActSum.toLocaleString()} (${ytdRollup.aEffPct.toFixed(1)}%) · Wtd UPH ${ytdRollup.aUphWeighted.toFixed(1)} · Avg Staff ${ytdRollup.aMpActAvg.toFixed(1)} vs STD ${Math.round(ytdRollup.aMpStdAvg)}`,
        `• Line B: ${ytdRollup.bOutActSum.toLocaleString()} (${ytdRollup.bEffPct.toFixed(1)}%) · Wtd UPH ${ytdRollup.bUphWeighted.toFixed(1)} · Avg Staff ${ytdRollup.bMpActAvg.toFixed(1)} vs STD ${Math.round(ytdRollup.bMpStdAvg)}`,
      ].join('\n');
    } else if (summary) {
      const mLabel = formatMonthShort(selectedViewPeriod, language);
      text = [
        `[${currentPeriodData?.plant || 'HTC Ref(泰国冰箱)'} · ${mLabel}]`,
        `• ${t('ภาพรวมทั้งเดือน', 'Month Overall', '全月总览')}: ${summary.cEffPct.toFixed(1)}% (${t('เฉลี่ย', 'Avg', '日均')} ${Math.round(summary.cOutActAvg).toLocaleString()} / ${Math.round(summary.cOutTgtAvg).toLocaleString()} ${t('ตัว/วัน', 'pcs/day', '台/天')} · ${t('รวม', 'Total', '合计')} ${summary.cOutActSum.toLocaleString()})`,
        `• Line A: Output ${summary.aEffPct.toFixed(1)}% (${Math.round(summary.aOutActAvg).toLocaleString()}/day) · UPH ${summary.aUphActDailyAvg.toFixed(1)}/${Math.round(summary.aUphTgtAvg)} (${summary.aUphEffPct.toFixed(1)}%) · Staff ${summary.aMpActAvg.toFixed(1)}/${Math.round(summary.aMpStdAvg)}`,
        `• Line B: Output ${summary.bEffPct.toFixed(1)}% (${Math.round(summary.bOutActAvg).toLocaleString()}/day) · UPH ${summary.bUphActDailyAvg.toFixed(1)}/${Math.round(summary.bUphTgtAvg)} (${summary.bUphEffPct.toFixed(1)}%) · Staff ${summary.bMpActAvg.toFixed(1)}/${Math.round(summary.bMpStdAvg)}`,
      ].join('\n');
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  // Export Multi-Sheet 12-Month Workbook (YTD 12-Month Rollup + every monthly daily matrix!)
  const handleExportExcel = () => {
    const wb = XLSX.utils.book_new();

    // Sheet 1: 12-Month Linked Summary
    const rollupRows = ytdRollup.valid.map(m => ({
      Period: m.periodKey,
      Month: formatMonthShort(m.periodKey, language),
      'Working Days': m.summary.n,
      'Line A Daily Avg Target': Math.round(m.summary.aOutTgtAvg),
      'Line A Daily Avg Act': Math.round(m.summary.aOutActAvg),
      'Line A Month Sum Act': m.summary.aOutActSum,
      'Line A Month Sum Gap': m.summary.aOutGapSum,
      'Line A Eff %': Number(m.summary.aEffPct.toFixed(1)),
      'Line A Avg UPH': Number(m.summary.aUphActDailyAvg.toFixed(1)),
      'Line A Target UPH': Math.round(m.summary.aUphTgtAvg),
      'Line A Avg Staff': Number(m.summary.aMpActAvg.toFixed(1)),
      'Line A STD Staff': Math.round(m.summary.aMpStdAvg),
      'Line B Daily Avg Target': Math.round(m.summary.bOutTgtAvg),
      'Line B Daily Avg Act': Math.round(m.summary.bOutActAvg),
      'Line B Month Sum Act': m.summary.bOutActSum,
      'Line B Month Sum Gap': m.summary.bOutGapSum,
      'Line B Eff %': Number(m.summary.bEffPct.toFixed(1)),
      'Line B Avg UPH': Number(m.summary.bUphActDailyAvg.toFixed(1)),
      'Line B Target UPH': Math.round(m.summary.bUphTgtAvg),
      'Line B Avg Staff': Number(m.summary.bMpActAvg.toFixed(1)),
      'Line B STD Staff': Math.round(m.summary.bMpStdAvg),
      'Total Daily Avg Output': Math.round(m.summary.cOutActAvg),
      'Total Month Sum Output': m.summary.cOutActSum,
      'Total Month Sum Target': m.summary.cOutTgtSum,
      'Total Eff %': Number(m.summary.cEffPct.toFixed(1)),
    }));
    const wsRollup = XLSX.utils.json_to_sheet(rollupRows);
    XLSX.utils.book_append_sheet(wb, wsRollup, '12-Month Summary');

    // Individual monthly sheets (prioritize currently selected month right after summary)
    const orderedKeys =
      selectedViewPeriod !== 'all-12'
        ? [selectedViewPeriod, ...ALL_2026_PERIOD_KEYS.filter(k => k !== selectedViewPeriod)]
        : [...ALL_2026_PERIOD_KEYS];

    orderedKeys.forEach(pKey => {
      const mItem = monthlySummaries.find(m => m.periodKey === pKey);
      if (!mItem?.summary) return;
      const dRows = mItem.summary.dayPoints.map(d => ({
        Day: d.day,
        Weekday: d.weekday,
        'Line A MP STD': d.lineA.manpowerStd,
        'Line A MP Act': d.lineA.manpowerAct,
        'Line A MP Diff': d.lineA.manpowerStd - d.lineA.manpowerAct,
        'Line A Target': d.lineA.outputTarget,
        'Line A Act': d.lineA.outputAct,
        'Line A Gap': d.lineA.outputAct - d.lineA.outputTarget,
        'Line A Hrs': d.lineA.workTime,
        'Line A UPH Tgt': d.lineA.uphTarget,
        'Line A UPH Act': d.lineA.uphAct,
        'Line A UPH Diff': d.lineA.uphDiff,
        'Line B MP STD': d.lineB.manpowerStd,
        'Line B MP Act': d.lineB.manpowerAct,
        'Line B MP Diff': d.lineB.manpowerStd - d.lineB.manpowerAct,
        'Line B Target': d.lineB.outputTarget,
        'Line B Act': d.lineB.outputAct,
        'Line B Gap': d.lineB.outputAct - d.lineB.outputTarget,
        'Line B Hrs': d.lineB.workTime,
        'Line B UPH Tgt': d.lineB.uphTarget,
        'Line B UPH Act': d.lineB.uphAct,
        'Line B UPH Diff': d.lineB.uphDiff,
        'SUM Output': d.sumAct,
        'Combined Target': d.sumTgt,
        'Capacity Eff %': Number(d.pct.toFixed(1)),
      }));
      const wsMonth = XLSX.utils.json_to_sheet(dRows);
      XLSX.utils.book_append_sheet(wb, wsMonth, pKey);
    });

    XLSX.writeFile(wb, `Standard_Capacity_Efficiency_2026_${selectedViewPeriod}.xlsx`);
  };

  const focusedDay =
    summary && summary.dayPoints.length > 0
      ? summary.dayPoints[Math.min(selectedDayIdx, summary.dayPoints.length - 1)]
      : null;

  return (
    <section
      aria-label={t(
        'ตารางเปรียบเทียบมาตรฐานรายวันและสรุปประสิทธิภาพทั้ง 12 เดือน',
        '12-Month Linked Daily Standard Capacity & Efficiency Summary',
        '全12个月每日标准产能对比与效率总结'
      )}
      className="bg-white border border-slate-200 rounded-md mb-5 overflow-hidden shadow-xs"
    >
      {/* 1. Header Bar */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded bg-[#0070c0] text-white flex items-center justify-center shrink-0">
            <Gauge className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
              {t(
                'เปรียบเทียบมาตรฐานรายวัน & ประสิทธิภาพจริง (เชื่อมโยงครบทั้ง 12 เดือน + ค่าเฉลี่ย/วัน + ผลรวมทั้งหมด)',
                'Standard Capacity, Manpower & UPH Benchmark (Linked All 12 Months · Daily Avg & Totals)',
                '每日标准产能、人力与 UPH 效率对比（全12个月联动 · 含日均与总计）'
              )}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {currentPeriodData?.plant || 'HTC Ref(泰国冰箱)'} ·{' '}
              {selectedViewPeriod === 'all-12'
                ? t(
                    `สรุปทั้ง 12 เดือน (2026-01 ถึง 2026-12 · ${ytdRollup.totalDays} วันทำงาน)`,
                    `All 12 Months YTD (2026-01 to 2026-12 · ${ytdRollup.totalDays} working days)`,
                    `全12个月累计 (2026-01 至 2026-12 · ${ytdRollup.totalDays} 工作日)`
                  )
                : `${formatMonthShort(selectedViewPeriod, language)} (${summary?.n ?? 0} ${t('วันทำงาน', 'working days', '工作日')}) · ${t('เฉลี่ย', 'Avg', '日均')} ${Math.round(summary?.cOutActAvg ?? 0).toLocaleString()} ${t('ตัว/วัน', 'pcs/day', '台/天')} (${(summary?.cEffPct ?? 0).toFixed(1)}%)`}
            </p>
          </div>
        </div>

        {/* Single-line Controls */}
        <div className="flex flex-wrap items-center gap-2">
          {selectedViewPeriod !== 'all-12' &&
            selectedViewPeriod !== activePeriodKey &&
            onSelectPeriod && (
              <button
                type="button"
                onClick={() => onSelectPeriod(selectedViewPeriod)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-[#0070c0] bg-slate-100 hover:bg-slate-200 border border-slate-300 rounded whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>{t('ซิงค์เดือนนี้กับตารางหลัก', 'Sync Main Table', '同步至主表')}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}

          <div className="inline-flex border border-slate-200 rounded overflow-hidden bg-white">
            {(['all', 'lineA', 'lineB'] as const).map((key, idx) => (
              <button
                key={key}
                type="button"
                onClick={() => setScopeLine(key)}
                className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  idx > 0 ? 'border-l border-slate-200' : ''
                } ${
                  scopeLine === key
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {key === 'all' ? t('รวม 2 ไลน์', 'Combined', '双线汇总') : key === 'lineA' ? 'Line A' : 'Line B'}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-slate-500" />}
            <span>{copied ? t('คัดลอกแล้ว', 'Copied', '已复制') : t('คัดลอกสรุป', 'Copy', '复制')}</span>
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>{t('Excel (12 เดือน)', 'Excel (12 Mo)', 'Excel (12个月)')}</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTable(!showTable)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showTable ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{showTable ? t('ซ่อนตาราง', 'Hide Table', '收起明细') : t('ดูตาราง', 'Show Table', '展开明细')}</span>
          </button>
        </div>
      </div>

      {/* 2. Interactive 12-Month Linked Navigation Strip */}
      <div className="px-4 py-2 border-b border-slate-200 bg-white flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => setSelectedViewPeriod('all-12')}
          className={`px-2.5 py-1 text-xs font-bold rounded border whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
            selectedViewPeriod === 'all-12'
              ? 'bg-[#0070c0] text-white border-[#0070c0]'
              : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
          }`}
        >
          {t('สรุปทั้ง 12 เดือน (YTD)', 'All 12 Months YTD', '全12个月汇总')}
        </button>

        <span className="text-slate-300 mx-0.5">|</span>

        {monthlySummaries.map(({ periodKey, summary: mSum }) => {
          const isSelected = selectedViewPeriod === periodKey;
          const pct = mSum?.cEffPct ?? 0;
          return (
            <button
              key={periodKey}
              type="button"
              onClick={() => {
                setSelectedViewPeriod(periodKey);
                if (onSelectPeriod && periodKey !== activePeriodKey) {
                  onSelectPeriod(periodKey);
                }
              }}
              className={`px-2 py-1 text-xs font-medium rounded border whitespace-nowrap shrink-0 transition-colors cursor-pointer tabular-nums ${
                isSelected
                  ? 'bg-slate-900 text-white border-slate-900 font-bold'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
              title={`${formatMonthShort(periodKey, language)}: ${mSum ? `${mSum.cOutActSum.toLocaleString()} pcs (${pct.toFixed(1)}%)` : '-'}`}
            >
              <span>{formatMonthShort(periodKey, language)}</span>
              {mSum && (
                <span
                  className={`ml-1 text-[10px] ${
                    isSelected
                      ? 'text-sky-200'
                      : pct >= 100
                        ? 'text-emerald-700'
                        : pct >= 85
                          ? 'text-amber-700'
                          : 'text-rose-700'
                  }`}
                >
                  {pct.toFixed(0)}%
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* MODE A: 12-MONTH YTD ROLLUP VIEW */}
      {selectedViewPeriod === 'all-12' ? (
        <>
          {/* 12-Month Verdict Banner */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-[#0070c0]">
                {ytdRollup.cEffPct >= 98 ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                )}
                <span>
                  {t('ประสิทธิภาพสะสมทั้งปี 12 เดือน (ม.ค.–ธ.ค. 2026)', 'Full-Year 12-Month Linked Efficiency (Jan–Dec 2026)', '全12个月累计联动效率 (2026年1–12月)')} ·{' '}
                  <span className="tabular-nums">{ytdRollup.cEffPct.toFixed(1)}%</span>
                </span>
              </div>
              {ytdRollup.bestMonth && ytdRollup.lowMonth && (
                <div className="text-xs text-slate-600 tabular-nums">
                  {t(
                    `เดือนสูงสุด: ${formatMonthShort(ytdRollup.bestMonth.periodKey, language)} (${ytdRollup.bestMonth.summary.cOutActSum.toLocaleString()} ตัว) · ต่ำสุด: ${formatMonthShort(ytdRollup.lowMonth.periodKey, language)} (${ytdRollup.lowMonth.summary.cOutActSum.toLocaleString()} ตัว)`,
                    `Best: ${formatMonthShort(ytdRollup.bestMonth.periodKey, language)} (${ytdRollup.bestMonth.summary.cOutActSum.toLocaleString()} pcs) · Lowest: ${formatMonthShort(ytdRollup.lowMonth.periodKey, language)} (${ytdRollup.lowMonth.summary.cOutActSum.toLocaleString()} pcs)`,
                    `最高月: ${formatMonthShort(ytdRollup.bestMonth.periodKey, language)} (${ytdRollup.bestMonth.summary.cOutActSum.toLocaleString()} 台) · 最低月: ${formatMonthShort(ytdRollup.lowMonth.periodKey, language)} (${ytdRollup.lowMonth.summary.cOutActSum.toLocaleString()} 台)`
                  )}
                </div>
              )}
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900 tabular-nums">
              {t(
                `ผลผลิตรวมทั้งปี 12 เดือน ${ytdRollup.cOutActSum.toLocaleString()} / ${ytdRollup.cOutTgtSum.toLocaleString()} ตัว (${ytdRollup.cEffPct.toFixed(1)}%) — เฉลี่ย ${Math.round(ytdRollup.cMonthAvgAct).toLocaleString()} ตัว/เดือน และ ${Math.round(ytdRollup.cDayAvgAct).toLocaleString()} ตัว/วัน`,
                `12-Month Cumulative Output: ${ytdRollup.cOutActSum.toLocaleString()} / ${ytdRollup.cOutTgtSum.toLocaleString()} pcs (${ytdRollup.cEffPct.toFixed(1)}%) — Avg ${Math.round(ytdRollup.cMonthAvgAct).toLocaleString()} pcs/month & ${Math.round(ytdRollup.cDayAvgAct).toLocaleString()} pcs/day`,
                `全年12个月总产出 ${ytdRollup.cOutActSum.toLocaleString()} / ${ytdRollup.cOutTgtSum.toLocaleString()} 台 (${ytdRollup.cEffPct.toFixed(1)}%) — 月均 ${Math.round(ytdRollup.cMonthAvgAct).toLocaleString()} 台 · 日均 ${Math.round(ytdRollup.cDayAvgAct).toLocaleString()} 台`
              )}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-700 tabular-nums">
              <span>
                • <strong>Line A YTD:</strong> {ytdRollup.aOutActSum.toLocaleString()} / {ytdRollup.aOutTgtSum.toLocaleString()} ({ytdRollup.aEffPct.toFixed(1)}%) · Wtd UPH {ytdRollup.aUphWeighted.toFixed(1)} · Avg Staff {ytdRollup.aMpActAvg.toFixed(1)}/{Math.round(ytdRollup.aMpStdAvg)}
              </span>
              <span>
                • <strong>Line B YTD:</strong> {ytdRollup.bOutActSum.toLocaleString()} / {ytdRollup.bOutTgtSum.toLocaleString()} ({ytdRollup.bEffPct.toFixed(1)}%) · Wtd UPH {ytdRollup.bUphWeighted.toFixed(1)} · Avg Staff {ytdRollup.bMpActAvg.toFixed(1)}/{Math.round(ytdRollup.bMpStdAvg)}
              </span>
            </div>
          </div>

          {/* 12-Month Stacked Output Chart */}
          <div className="px-4 py-3 border-b border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <BarChart3 className="w-4 h-4 text-[#0070c0]" />
                <span>
                  {t(
                    'กราฟเชื่อมโยงยอดผลิตและ % ประสิทธิภาพทั้ง 12 เดือน (คลิกเดือนเพื่อเปิดตารางเปรียบเทียบรายวัน)',
                    '12-Month Linked Output & Efficiency Trend (click any month to open its daily benchmark table)',
                    '全12个月产出与效率联动图（点击任意月份打开每日标准对比表）'
                  )}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#0070c0] inline-block rounded-xs" />
                  <span>Line A</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-emerald-500 inline-block rounded-xs" />
                  <span>Line B</span>
                </span>
              </div>
            </div>

            {(() => {
              const maxMonthSum = Math.max(
                ...ytdRollup.valid.map(m =>
                  scopeLine === 'lineA'
                    ? m.summary.aOutActSum
                    : scopeLine === 'lineB'
                      ? m.summary.bOutActSum
                      : m.summary.cOutActSum
                ),
                10000
              );
              return (
                <div className="grid grid-cols-4 sm:grid-cols-6 lg:grid-cols-12 gap-1.5 items-end">
                  {monthlySummaries.map(({ periodKey, summary: mSum }) => {
                    const aVal = mSum?.aOutActSum ?? 0;
                    const bVal = mSum?.bOutActSum ?? 0;
                    const totVal =
                      scopeLine === 'lineA' ? aVal : scopeLine === 'lineB' ? bVal : aVal + bVal;
                    const effVal =
                      scopeLine === 'lineA'
                        ? mSum?.aEffPct ?? 0
                        : scopeLine === 'lineB'
                          ? mSum?.bEffPct ?? 0
                          : mSum?.cEffPct ?? 0;
                    const aH = Math.round((aVal / maxMonthSum) * 92);
                    const bH = Math.round((bVal / maxMonthSum) * 92);
                    return (
                      <button
                        key={periodKey}
                        type="button"
                        onClick={() => {
                          setSelectedViewPeriod(periodKey);
                          onSelectPeriod?.(periodKey);
                        }}
                        className="flex flex-col items-center p-1 rounded border border-transparent hover:border-slate-300 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <span className="text-[10px] font-bold text-slate-800 tabular-nums mb-1">
                          {totVal > 0 ? `${(totVal / 1000).toFixed(1)}k` : '-'}
                        </span>
                        <div className="w-full h-[92px] bg-slate-100/70 rounded-xs flex flex-col justify-end overflow-hidden px-1">
                          {scopeLine !== 'lineA' && bVal > 0 && (
                            <div
                              className="w-full bg-emerald-500"
                              style={{ height: `${Math.max(3, bH)}px` }}
                            />
                          )}
                          {scopeLine !== 'lineB' && aVal > 0 && (
                            <div
                              className="w-full bg-[#0070c0]"
                              style={{ height: `${Math.max(3, aH)}px` }}
                            />
                          )}
                        </div>
                        <span
                          className={`text-[10px] font-semibold tabular-nums mt-1 ${
                            effVal >= 100
                              ? 'text-emerald-700'
                              : effVal >= 85
                                ? 'text-[#0070c0]'
                                : 'text-rose-700'
                          }`}
                        >
                          {effVal.toFixed(0)}%
                        </span>
                        <span className="text-[10px] font-medium text-slate-600 whitespace-nowrap">
                          {formatMonthShort(periodKey, language)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}
          </div>

          {/* 12-Month Linked Comparison Table */}
          {showTable && (
            <div className="overflow-x-auto">
              <table className="w-full text-[11px] border-collapse tabular-nums">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-300">
                    <th className="py-2 px-2.5 text-left font-bold border-r border-slate-200 whitespace-nowrap">
                      {t('เดือน', 'Month', '月份')}
                    </th>
                    <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                      {t('วันทำงาน', 'Days', '天数')}
                    </th>
                    {scopeLine !== 'lineB' && (
                      <>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                          Line A {t('เฉลี่ย/วัน', 'Avg/d', '日均')}
                        </th>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                          Line A {t('รวม', 'Sum', '合计')}
                        </th>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                          A UPH
                        </th>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-300 whitespace-nowrap">
                          A {t('คน/STD', 'Staff', '人数')}
                        </th>
                      </>
                    )}
                    {scopeLine !== 'lineA' && (
                      <>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                          Line B {t('เฉลี่ย/วัน', 'Avg/d', '日均')}
                        </th>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                          Line B {t('รวม', 'Sum', '合计')}
                        </th>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                          B UPH
                        </th>
                        <th className="py-2 px-2 text-right font-bold border-r border-slate-300 whitespace-nowrap">
                          B {t('คน/STD', 'Staff', '人数')}
                        </th>
                      </>
                    )}
                    <th className="py-2 px-2 text-right font-bold bg-slate-100 text-[#0070c0] border-r border-slate-200 whitespace-nowrap">
                      {t('รวมเฉลี่ย/วัน (AVG)', 'Daily AVG', '日均总产')}
                    </th>
                    <th className="py-2 px-2 text-right font-bold bg-slate-100 text-slate-900 border-r border-slate-200 whitespace-nowrap">
                      {t('ผลรวมเดือน (SUM)', 'Month SUM', '月总产出')}
                    </th>
                    <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                      {t('เป้าเดือน', 'Target', '月目标')}
                    </th>
                    <th className="py-2 px-2 text-right font-bold border-r border-slate-200 whitespace-nowrap">
                      {t('% ประสิทธิภาพ', 'Eff %', '达成率')}
                    </th>
                    <th className="py-2 px-2 text-center font-bold whitespace-nowrap">
                      {t('เจาะรายวัน', 'Drill', '明细')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {ytdRollup.valid.map(({ periodKey, summary: mSum }) => (
                    <tr key={periodKey} className="hover:bg-slate-50/70">
                      <td className="py-1.5 px-2.5 font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                        {formatMonthShort(periodKey, language)}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-600 border-r border-slate-200">
                        {mSum.n}
                      </td>
                      {scopeLine !== 'lineB' && (
                        <>
                          <td className="py-1.5 px-2 text-right text-slate-800 border-r border-slate-200">
                            {Math.round(mSum.aOutActAvg).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2 text-right font-semibold text-slate-900 border-r border-slate-200">
                            {mSum.aOutActSum.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2 text-right border-r border-slate-200">
                            <span className="font-semibold text-slate-900">{mSum.aUphWeighted.toFixed(0)}</span>
                            <span className="text-slate-400">/{Math.round(mSum.aUphTgtAvg)}</span>
                          </td>
                          <td className="py-1.5 px-2 text-right text-slate-600 border-r border-slate-300">
                            {mSum.aMpActAvg.toFixed(0)}/{Math.round(mSum.aMpStdAvg)}
                          </td>
                        </>
                      )}
                      {scopeLine !== 'lineA' && (
                        <>
                          <td className="py-1.5 px-2 text-right text-slate-800 border-r border-slate-200">
                            {Math.round(mSum.bOutActAvg).toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2 text-right font-semibold text-slate-900 border-r border-slate-200">
                            {mSum.bOutActSum.toLocaleString()}
                          </td>
                          <td className="py-1.5 px-2 text-right border-r border-slate-200">
                            <span className="font-semibold text-slate-900">{mSum.bUphWeighted.toFixed(0)}</span>
                            <span className="text-slate-400">/{Math.round(mSum.bUphTgtAvg)}</span>
                          </td>
                          <td className="py-1.5 px-2 text-right text-slate-600 border-r border-slate-300">
                            {mSum.bMpActAvg.toFixed(0)}/{Math.round(mSum.bMpStdAvg)}
                          </td>
                        </>
                      )}
                      <td className="py-1.5 px-2 text-right font-bold text-[#0070c0] bg-slate-50 border-r border-slate-200">
                        {Math.round(mSum.cOutActAvg).toLocaleString()}
                      </td>
                      <td className="py-1.5 px-2 text-right font-bold text-slate-900 bg-slate-50 border-r border-slate-200">
                        {mSum.cOutActSum.toLocaleString()}
                      </td>
                      <td className="py-1.5 px-2 text-right text-slate-600 border-r border-slate-200">
                        {mSum.cOutTgtSum.toLocaleString()}
                      </td>
                      <td
                        className={`py-1.5 px-2 text-right font-bold border-r border-slate-200 ${
                          mSum.cEffPct >= 100
                            ? 'text-emerald-700'
                            : mSum.cEffPct >= 85
                              ? 'text-[#0070c0]'
                              : 'text-rose-700'
                        }`}
                      >
                        {mSum.cEffPct.toFixed(1)}%
                      </td>
                      <td className="py-1.5 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedViewPeriod(periodKey);
                            onSelectPeriod?.(periodKey);
                          }}
                          className="text-[#0070c0] hover:underline font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {t('ดูรายวัน →', 'Daily →', '明细 →')}
                        </button>
                      </td>
                    </tr>
                  ))}

                  {/* YTD AVG per Month Row */}
                  <tr className="bg-slate-100 font-bold border-t-2 border-slate-300">
                    <td className="py-1.5 px-2.5 text-[#0070c0] border-r border-slate-200 whitespace-nowrap">
                      {t('เฉลี่ย/เดือน (AVG)', 'Monthly AVG', '月均')}
                    </td>
                    <td className="py-1.5 px-2 text-right text-slate-700 border-r border-slate-200">
                      {(ytdRollup.totalDays / ytdRollup.monthsCount).toFixed(1)}
                    </td>
                    {scopeLine !== 'lineB' && (
                      <>
                        <td className="py-1.5 px-2 text-right text-slate-800 border-r border-slate-200">
                          {Math.round(ytdRollup.aDayAvgAct).toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-900 border-r border-slate-200">
                          {Math.round(ytdRollup.aMonthAvgAct).toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-800 border-r border-slate-200">
                          {ytdRollup.aUphWeighted.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-700 border-r border-slate-300">
                          {ytdRollup.aMpActAvg.toFixed(0)}/{Math.round(ytdRollup.aMpStdAvg)}
                        </td>
                      </>
                    )}
                    {scopeLine !== 'lineA' && (
                      <>
                        <td className="py-1.5 px-2 text-right text-slate-800 border-r border-slate-200">
                          {Math.round(ytdRollup.bDayAvgAct).toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-900 border-r border-slate-200">
                          {Math.round(ytdRollup.bMonthAvgAct).toLocaleString()}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-800 border-r border-slate-200">
                          {ytdRollup.bUphWeighted.toFixed(1)}
                        </td>
                        <td className="py-1.5 px-2 text-right text-slate-700 border-r border-slate-300">
                          {ytdRollup.bMpActAvg.toFixed(0)}/{Math.round(ytdRollup.bMpStdAvg)}
                        </td>
                      </>
                    )}
                    <td className="py-1.5 px-2 text-right text-[#0070c0] border-r border-slate-200">
                      {Math.round(ytdRollup.cDayAvgAct).toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right text-slate-900 border-r border-slate-200">
                      {Math.round(ytdRollup.cMonthAvgAct).toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right text-slate-700 border-r border-slate-200">
                      {Math.round(ytdRollup.cOutTgtSum / ytdRollup.monthsCount).toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right text-[#0070c0] border-r border-slate-200">
                      {ytdRollup.cEffPct.toFixed(1)}%
                    </td>
                    <td className="py-1.5 px-2 text-center text-slate-400">-</td>
                  </tr>

                  {/* YTD SUM 12 Months Row */}
                  <tr className="bg-slate-900 text-white font-bold">
                    <td className="py-2 px-2.5 border-r border-slate-700 whitespace-nowrap">
                      {t('รวมทั้งปี 12 เดือน (SUM)', '12-Mo YTD SUM', '全年合计 (SUM)')}
                    </td>
                    <td className="py-2 px-2 text-right border-r border-slate-700">
                      {ytdRollup.totalDays}
                    </td>
                    {scopeLine !== 'lineB' && (
                      <>
                        <td className="py-2 px-2 text-right border-r border-slate-700 text-slate-300">
                          {Math.round(ytdRollup.aDayAvgAct).toLocaleString()}/d
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-700 text-sky-300">
                          {ytdRollup.aOutActSum.toLocaleString()}
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-700">
                          {ytdRollup.aUphWeighted.toFixed(1)}
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-700 text-slate-300">
                          {ytdRollup.aWtSum.toLocaleString()}h
                        </td>
                      </>
                    )}
                    {scopeLine !== 'lineA' && (
                      <>
                        <td className="py-2 px-2 text-right border-r border-slate-700 text-slate-300">
                          {Math.round(ytdRollup.bDayAvgAct).toLocaleString()}/d
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-700 text-emerald-300">
                          {ytdRollup.bOutActSum.toLocaleString()}
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-700">
                          {ytdRollup.bUphWeighted.toFixed(1)}
                        </td>
                        <td className="py-2 px-2 text-right border-r border-slate-700 text-slate-300">
                          {ytdRollup.bWtSum.toLocaleString()}h
                        </td>
                      </>
                    )}
                    <td className="py-2 px-2 text-right bg-slate-800 text-sky-300 border-r border-slate-700">
                      {Math.round(ytdRollup.cDayAvgAct).toLocaleString()}/d
                    </td>
                    <td className="py-2 px-2 text-right bg-slate-800 text-emerald-300 border-r border-slate-700">
                      {ytdRollup.cOutActSum.toLocaleString()}
                    </td>
                    <td className="py-2 px-2 text-right border-r border-slate-700">
                      {ytdRollup.cOutTgtSum.toLocaleString()}
                    </td>
                    <td className="py-2 px-2 text-right border-r border-slate-700">
                      {ytdRollup.cEffPct.toFixed(1)}%
                    </td>
                    <td className="py-2 px-2 text-center text-slate-400">12 Mo</td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : summary && currentPeriodData ? (
        /* MODE B: SINGLE MONTH DAILY BENCHMARK VIEW */
        <>
          {/* 2. Executive Efficiency Verdict Banner */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="inline-flex items-center gap-2 text-xs font-bold text-amber-600">
                {summary.cEffPct >= 100 ? (
                  <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                ) : (
                  <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                )}
                <span>
                  {formatMonthShort(selectedViewPeriod, language)} ·{' '}
                  {t('ประสิทธิภาพที่เป็นอยู่ปัจจุบัน', 'Current Efficiency Verdict', '当月生产效率诊断')} ·{' '}
                  <span className="tabular-nums">{summary.cEffPct.toFixed(1)}%</span>
                </span>
              </div>
              <div className="text-xs text-slate-600 tabular-nums">
                {t(
                  `พีคสุด: วันที่ ${summary.peakDay.day} (${summary.peakDay.sumAct.toLocaleString()} ตัว · ${summary.peakDay.pct.toFixed(1)}%) · ต่ำสุด: วันที่ ${summary.lowDay.day} (${summary.lowDay.sumAct.toLocaleString()} ตัว · ${summary.lowDay.pct.toFixed(1)}%)`,
                  `Peak: Day ${summary.peakDay.day} (${summary.peakDay.sumAct.toLocaleString()} pcs · ${summary.peakDay.pct.toFixed(1)}%) · Low: Day ${summary.lowDay.day} (${summary.lowDay.sumAct.toLocaleString()} pcs · ${summary.lowDay.pct.toFixed(1)}%)`,
                  `最高: ${summary.peakDay.day}日 (${summary.peakDay.sumAct.toLocaleString()} 台 · ${summary.peakDay.pct.toFixed(1)}%) · 最低: ${summary.lowDay.day}日 (${summary.lowDay.sumAct.toLocaleString()} 台 · ${summary.lowDay.pct.toFixed(1)}%)`
                )}
              </div>
            </div>
            <p className="mt-1 text-sm font-semibold text-slate-900">
              {summary.cEffPct >= 100
                ? t(
                    `บรรลุเกินมาตรฐานที่ ${summary.cEffPct.toFixed(1)}% — Line A ทำได้ ${summary.aEffPct.toFixed(1)}% และ Line B ทำได้ ${summary.bEffPct.toFixed(1)}%`,
                    `Exceeding Benchmark at ${summary.cEffPct.toFixed(1)}% — Line A ${summary.aEffPct.toFixed(1)}% & Line B ${summary.bEffPct.toFixed(1)}%`,
                    `整体超越标准达 ${summary.cEffPct.toFixed(1)}% — A线 ${summary.aEffPct.toFixed(1)}% · B线 ${summary.bEffPct.toFixed(1)}%`
                  )
                : t(
                    `ประสิทธิภาพอยู่ที่ ${summary.cEffPct.toFixed(1)}% ของเป้ามาตรฐาน — Line A ทำได้ ${summary.aEffPct.toFixed(1)}% และ Line B ทำได้ ${summary.bEffPct.toFixed(1)}%`,
                    `Operating at ${summary.cEffPct.toFixed(1)}% of Benchmark — Line A ${summary.aEffPct.toFixed(1)}% vs Line B ${summary.bEffPct.toFixed(1)}%`,
                    `当前效率为标准目标的 ${summary.cEffPct.toFixed(1)}% — A线 ${summary.aEffPct.toFixed(1)}% · B线 ${summary.bEffPct.toFixed(1)}%`
                  )}
            </p>
            <div className="mt-1.5 flex flex-wrap gap-x-6 gap-y-1 text-xs text-slate-700 tabular-nums">
              <span>
                • <strong>{t('ค่าเฉลี่ยผลผลิตรวม', 'Avg Output', '日均总产出')}:</strong>{' '}
                {Math.round(summary.cOutActAvg).toLocaleString()} / {Math.round(summary.cOutTgtAvg).toLocaleString()} {t('ตัว/วัน', 'pcs/day', '台/天')} (Gap {summary.cOutGapAvg >= 0 ? `+${Math.round(summary.cOutGapAvg).toLocaleString()}` : Math.round(summary.cOutGapAvg).toLocaleString()}/day)
              </span>
              <span>
                • <strong>{t('ค่าเฉลี่ย UPH', 'Avg UPH', '平均 UPH')}:</strong>{' '}
                Line A {summary.aUphActDailyAvg.toFixed(1)}/{Math.round(summary.aUphTgtAvg)} ({summary.aUphEffPct.toFixed(1)}%) · Line B {summary.bUphActDailyAvg.toFixed(1)}/{Math.round(summary.bUphTgtAvg)} ({summary.bUphEffPct.toFixed(1)}%)
              </span>
              <span>
                • <strong>{t('กำลังคนเฉลี่ย vs STD', 'Avg Staff vs STD', '日均人数对比标准')}:</strong>{' '}
                {summary.cMpActAvg.toFixed(1)} vs {Math.round(summary.cMpStdAvg)} {t('คน', 'ppl', '人')}
              </span>
            </div>
          </div>

          {/* 3. Concise 3-Column Comparison Strip */}
          <div className="grid grid-cols-1 lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 border-b border-slate-200">
            {[
              {
                key: 'lineA',
                title: 'Line A',
                subtitle: `${summary.aActiveDays} ${t('วันทำงาน', 'operating days', '运行日')}`,
                statusTag: `${summary.aEffPct.toFixed(1)}%`,
                statusColor: summary.aEffPct >= 100 ? 'text-emerald-700' : summary.aEffPct >= 85 ? 'text-[#0070c0]' : 'text-rose-700',
                barColor: summary.aEffPct >= 100 ? 'bg-emerald-600' : summary.aEffPct >= 85 ? 'bg-[#0070c0]' : 'bg-rose-500',
                outAvgAct: summary.aOutActAvg,
                outAvgTgt: summary.aOutTgtAvg,
                outAvgGap: summary.aOutGapAvg,
                outSumAct: summary.aOutActSum,
                outSumTgt: summary.aOutTgtSum,
                effPct: summary.aEffPct,
                uphActAvg: summary.aUphActDailyAvg,
                uphWeighted: summary.aUphWeighted,
                uphTgt: summary.aUphTgtAvg,
                uphEffPct: summary.aUphEffPct,
                uphPassDays: summary.aUphPassDays,
                outPassDays: summary.aOutPassDays,
                activeDaysCount: summary.aActiveDays,
                mpActAvg: summary.aMpActAvg,
                mpStdAvg: summary.aMpStdAvg,
                mpDiffAvg: summary.aMpDiffAvg,
                wtAvg: summary.aWtAvg,
                upphAct: summary.aUpphAct,
                upphStd: summary.aUpphStd,
              },
              {
                key: 'lineB',
                title: 'Line B',
                subtitle: `${summary.bActiveDays} ${t('วันทำงาน', 'operating days', '运行日')}`,
                statusTag: `${summary.bEffPct.toFixed(1)}%`,
                statusColor: summary.bEffPct >= 100 ? 'text-emerald-700' : summary.bEffPct >= 85 ? 'text-[#0070c0]' : 'text-rose-700',
                barColor: summary.bEffPct >= 100 ? 'bg-emerald-600' : summary.bEffPct >= 85 ? 'bg-[#0070c0]' : 'bg-rose-500',
                outAvgAct: summary.bOutActAvg,
                outAvgTgt: summary.bOutTgtAvg,
                outAvgGap: summary.bOutGapAvg,
                outSumAct: summary.bOutActSum,
                outSumTgt: summary.bOutTgtSum,
                effPct: summary.bEffPct,
                uphActAvg: summary.bUphActDailyAvg,
                uphWeighted: summary.bUphWeighted,
                uphTgt: summary.bUphTgtAvg,
                uphEffPct: summary.bUphEffPct,
                uphPassDays: summary.bUphPassDays,
                outPassDays: summary.bOutPassDays,
                activeDaysCount: summary.bActiveDays,
                mpActAvg: summary.bMpActAvg,
                mpStdAvg: summary.bMpStdAvg,
                mpDiffAvg: summary.bMpDiffAvg,
                wtAvg: summary.bWtAvg,
                upphAct: summary.bUpphAct,
                upphStd: summary.bUpphStd,
              },
              {
                key: 'all',
                title: t('รวม 2 ไลน์ (Factory)', 'Combined Factory (A + B)', '全厂双线汇总'),
                subtitle: `${summary.n} ${t('วันทำงาน', 'working days', '工作日')} · ${formatMonthShort(selectedViewPeriod, language)}`,
                statusTag: `${summary.cEffPct.toFixed(1)}%`,
                statusColor: summary.cEffPct >= 100 ? 'text-emerald-700' : 'text-[#0070c0]',
                barColor: summary.cEffPct >= 100 ? 'bg-emerald-600' : 'bg-[#0070c0]',
                outAvgAct: summary.cOutActAvg,
                outAvgTgt: summary.cOutTgtAvg,
                outAvgGap: summary.cOutGapAvg,
                outSumAct: summary.cOutActSum,
                outSumTgt: summary.cOutTgtSum,
                effPct: summary.cEffPct,
                uphActAvg: summary.cWeightedUphAct,
                uphWeighted: summary.cWeightedUphAct,
                uphTgt: summary.cWeightedUphTgt,
                uphEffPct: summary.cWeightedUphTgt > 0 ? (summary.cWeightedUphAct / summary.cWeightedUphTgt) * 100 : 0,
                uphPassDays: summary.dayPoints.filter(d => d.pct >= 90).length,
                outPassDays: summary.dayPoints.filter(d => d.pct >= 90).length,
                activeDaysCount: summary.n,
                mpActAvg: summary.cMpActAvg,
                mpStdAvg: summary.cMpStdAvg,
                mpDiffAvg: summary.cMpDiffAvg,
                wtAvg: summary.cWtAvg,
                upphAct: summary.cUpphAct,
                upphStd: summary.cUpphStd,
              },
            ]
              .filter(card => scopeLine === 'all' || card.key === scopeLine)
              .map(card => (
                <div key={card.key} className="p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">{card.title}</h3>
                      <p className="text-[11px] text-slate-500">{card.subtitle}</p>
                    </div>
                    <span className={`text-sm font-bold tabular-nums ${card.statusColor}`}>
                      {card.statusTag}
                    </span>
                  </div>

                  <div className="mt-2.5 w-full h-2 bg-slate-100 rounded-xs overflow-hidden">
                    <div
                      className={`h-full ${card.barColor}`}
                      style={{ width: `${Math.min(100, card.effPct)}%` }}
                    />
                  </div>

                  <div className="mt-3 space-y-2 text-xs tabular-nums">
                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">{t('ผลผลิตเฉลี่ย / วัน', 'Avg Output / Day', '日均产出 / 目标')}</span>
                      <span className="font-semibold text-slate-900">
                        {Math.round(card.outAvgAct).toLocaleString()}{' '}
                        <span className="text-slate-400 font-normal">/ {Math.round(card.outAvgTgt).toLocaleString()}</span>{' '}
                        <span className={card.outAvgGap >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                          ({card.outAvgGap >= 0 ? '+' : ''}
                          {Math.round(card.outAvgGap).toLocaleString()})
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">{t(`ผลผลิตรวม (${card.activeDaysCount} วัน)`, `Total Act (${card.activeDaysCount}d)`, `累计产出 (${card.activeDaysCount}天)`)}</span>
                      <span className="font-semibold text-slate-900">
                        {card.outSumAct.toLocaleString()}{' '}
                        <span className="text-slate-400 font-normal">/ {card.outSumTgt.toLocaleString()}</span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">
                        {card.key === 'all'
                          ? t('UPH ถ่วงน้ำหนักรวม', 'Weighted Avg UPH', '综合加权 UPH')
                          : t('UPH เฉลี่ย vs เป้า', 'Avg UPH vs Target', '日均 UPH 对比目标')}
                      </span>
                      <span className="font-semibold text-slate-900">
                        {card.uphActAvg.toFixed(1)}{' '}
                        <span className="text-slate-400 font-normal">/ {card.uphTgt.toFixed(card.key === 'all' ? 1 : 0)}</span>{' '}
                        <span className={card.uphEffPct >= 95 ? 'text-emerald-700' : 'text-amber-700'}>
                          ({card.uphEffPct.toFixed(1)}%)
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between py-1 border-b border-slate-100">
                      <span className="text-slate-500">{t('กำลังคนเฉลี่ย vs STD', 'Manpower vs STD', '出勤人数 vs 标准')}</span>
                      <span className="font-semibold text-slate-900">
                        {card.mpActAvg.toFixed(1)}{' '}
                        <span className="text-slate-400 font-normal">/ {Math.round(card.mpStdAvg)}</span>{' '}
                        <span className={card.mpDiffAvg >= 0 ? 'text-emerald-700' : 'text-rose-700'}>
                          ({card.mpDiffAvg >= 0 ? `+${card.mpDiffAvg.toFixed(1)}` : `${card.mpDiffAvg.toFixed(1)}`})
                        </span>
                      </span>
                    </div>

                    <div className="flex items-center justify-between py-1">
                      <span className="text-slate-500">
                        {t('เวลาเดินเครื่อง · UPPH', 'Work Hrs · UPPH', '平均工时 · 人效 UPPH')}
                      </span>
                      <span className="font-semibold text-slate-800">
                        {card.wtAvg.toFixed(1)}h/{t('วัน', 'd', '天')} ·{' '}
                        <span className="text-[#0070c0]">{card.upphAct.toFixed(2)}</span>{' '}
                        <span className="text-slate-400 font-normal">(STD {card.upphStd.toFixed(2)})</span>
                      </span>
                    </div>

                    <div className="pt-1 text-[11px] text-slate-500 flex items-center justify-between">
                      <span>
                        {card.key === 'all'
                          ? t(`วันที่ผลิต ≥90%: ${card.outPassDays}/${card.activeDaysCount} วัน`, `Days ≥90%: ${card.outPassDays}/${card.activeDaysCount}`, `达成≥90%: ${card.outPassDays}/${card.activeDaysCount}天`)
                          : t(`เข้าเป้า Output ${card.outPassDays}/${card.activeDaysCount} · UPH ${card.uphPassDays}/${card.activeDaysCount}`, `Hit Out ${card.outPassDays}/${card.activeDaysCount} · UPH ${card.uphPassDays}/${card.activeDaysCount}`, `产出达标 ${card.outPassDays}/${card.activeDaysCount} · UPH ${card.uphPassDays}/${card.activeDaysCount}`)}
                      </span>
                      <span className="font-medium text-slate-700">
                        {card.key === 'all'
                          ? `${summary.cWtSum}h`
                          : `${t('ถ่วงน้ำหนัก', 'Wtd', '加权')} ${card.uphWeighted.toFixed(1)}`}
                      </span>
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* 4. Visual Daily Stacked Output Bar Strip */}
          <div className="px-4 py-3 border-b border-slate-200 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-slate-800">
                <BarChart3 className="w-4 h-4 text-[#0070c0]" />
                <span>
                  {t(
                    `ยอดผลิตรวมรายวัน ${formatMonthShort(selectedViewPeriod, language)} และ % ประสิทธิภาพ (คลิกแท่งกราฟเพื่อดูรายละเอียด)`,
                    `${formatMonthShort(selectedViewPeriod, language)} Daily Output & % Efficiency (click any bar to inspect)`,
                    `${formatMonthShort(selectedViewPeriod, language)} 每日总产出与达成率（点击柱条查看明细）`
                  )}
                </span>
              </div>
              <div className="flex items-center gap-3 text-[11px] text-slate-600 tabular-nums">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-[#0070c0] inline-block rounded-xs" />
                  <span>Line A</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-emerald-500 inline-block rounded-xs" />
                  <span>Line B</span>
                </span>
              </div>
            </div>

            {(() => {
              const maxBarVal = Math.max(
                ...summary.dayPoints.map(d =>
                  scopeLine === 'lineA'
                    ? Math.max(d.lineA.outputAct, d.lineA.outputTarget)
                    : scopeLine === 'lineB'
                      ? Math.max(d.lineB.outputAct, d.lineB.outputTarget)
                      : Math.max(d.sumAct, d.sumTgt)
                ),
                1000
              );
              return (
                <div className="grid grid-cols-[repeat(auto-fill,minmax(42px,1fr))] gap-1 items-end">
                  {summary.dayPoints.map((d, idx) => {
                    const isSelected = idx === selectedDayIdx;
                    const aH = Math.round((d.lineA.outputAct / maxBarVal) * 84);
                    const bH = Math.round((d.lineB.outputAct / maxBarVal) * 84);
                    const displayTotal =
                      scopeLine === 'lineA'
                        ? d.lineA.outputAct
                        : scopeLine === 'lineB'
                          ? d.lineB.outputAct
                          : d.sumAct;
                    const displayPct =
                      scopeLine === 'lineA' ? d.aPct : scopeLine === 'lineB' ? d.bPct : d.pct;

                    return (
                      <button
                        key={d.day}
                        type="button"
                        onClick={() => setSelectedDayIdx(idx)}
                        className={`flex flex-col items-center p-1 rounded border transition-colors cursor-pointer ${
                          isSelected
                            ? 'border-[#0070c0] bg-slate-50 ring-1 ring-[#0070c0]'
                            : 'border-transparent hover:bg-slate-50'
                        }`}
                      >
                        <span className="text-[9px] font-bold text-slate-800 tabular-nums mb-1">
                          {displayTotal > 0 ? displayTotal.toLocaleString() : '0'}
                        </span>
                        <div className="w-full h-[84px] bg-slate-100/70 rounded-xs flex flex-col justify-end overflow-hidden px-0.5">
                          {scopeLine !== 'lineA' && d.lineB.outputAct > 0 && (
                            <div
                              className="w-full bg-emerald-500"
                              style={{ height: `${Math.max(3, bH)}px` }}
                            />
                          )}
                          {scopeLine !== 'lineB' && d.lineA.outputAct > 0 && (
                            <div
                              className="w-full bg-[#0070c0]"
                              style={{ height: `${Math.max(3, aH)}px` }}
                            />
                          )}
                        </div>
                        <span
                          className={`text-[9px] font-semibold tabular-nums mt-1 ${
                            displayPct >= 100
                              ? 'text-emerald-700'
                              : displayPct >= 85
                                ? 'text-[#0070c0]'
                                : 'text-rose-700'
                          }`}
                        >
                          {displayPct.toFixed(0)}%
                        </span>
                        <span className="text-[9px] font-medium text-slate-600 tabular-nums">
                          {d.day} {d.weekday.slice(0, 2)}
                        </span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {focusedDay && (
              <div className="mt-2.5 pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700 tabular-nums">
                <div className="font-semibold text-slate-900">
                  {t('รายละเอียดวันที่เลือก', 'Selected Day Detail', '选中日期明细')}:{' '}
                  <span className="text-[#0070c0]">
                    {focusedDay.day} ({focusedDay.weekday})
                  </span>{' '}
                  · SUM Output {focusedDay.sumAct.toLocaleString()} / {focusedDay.sumTgt.toLocaleString()} ({focusedDay.pct.toFixed(1)}%)
                </div>
                <div className="flex flex-wrap items-center gap-4 text-xs">
                  <span>
                    <strong>Line A:</strong> {focusedDay.lineA.outputAct.toLocaleString()} ({focusedDay.lineA.outputAct - focusedDay.lineA.outputTarget >= 0 ? `+${focusedDay.lineA.outputAct - focusedDay.lineA.outputTarget}` : focusedDay.lineA.outputAct - focusedDay.lineA.outputTarget}) · UPH {focusedDay.lineA.uphAct} ({focusedDay.lineA.uphDiff >= 0 ? `+${focusedDay.lineA.uphDiff}` : focusedDay.lineA.uphDiff}) · {focusedDay.lineA.workTime}h · {focusedDay.lineA.manpowerAct} {t('คน', 'ppl', '人')}
                  </span>
                  <span>
                    <strong>Line B:</strong> {focusedDay.lineB.outputAct.toLocaleString()} ({focusedDay.lineB.outputAct - focusedDay.lineB.outputTarget >= 0 ? `+${focusedDay.lineB.outputAct - focusedDay.lineB.outputTarget}` : focusedDay.lineB.outputAct - focusedDay.lineB.outputTarget}) · UPH {focusedDay.lineB.uphAct} ({focusedDay.lineB.uphDiff >= 0 ? `+${focusedDay.lineB.uphDiff}` : focusedDay.lineB.uphDiff}) · {focusedDay.lineB.workTime}h · {focusedDay.lineB.manpowerAct} {t('คน', 'ppl', '人')}
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* 5. Detailed Monthly Benchmark Table with Pinned Daily AVG & SUM Columns */}
          {showTable && (
            <div className="overflow-x-auto">
              <div className="px-4 py-2 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-slate-700">
                  {t(
                    `ตารางข้อมูลเปรียบเทียบมาตรฐานรายวัน · ${formatMonthShort(selectedViewPeriod, language)} (${summary.n} วัน · พร้อมคอลัมน์ค่าเฉลี่ย/วัน และผลรวมทั้งหมด)`,
                    `Daily Standard Capacity & Manpower Matrix · ${formatMonthShort(selectedViewPeriod, language)} (${summary.n} days · with AVG & SUM)`,
                    `每日标准产能与人力明细表 · ${formatMonthShort(selectedViewPeriod, language)} (${summary.n}天 · 含日均与合计)`
                  )}
                </span>
                <span className="text-[11px] text-slate-500 inline-flex items-center gap-1">
                  <Edit3 className="w-3 h-3" />
                  <span>
                    {isEditMode
                      ? t('โหมดแก้ไขเปิดอยู่: คลิกตัวเลขเพื่อแก้และบันทึกขึ้น Cloud ทันที', 'Edit Mode Active: Click any number to edit & auto-sync', '编辑模式已开启：点击数字即可修改并同步')
                      : t('เปิด "โหมดแก้ไขตาราง" ด้านบนหากต้องการแก้ไขตัวเลขในตารางนี้', 'Enable "Table Edit Mode" at the top to edit cells', '开启顶部“表格编辑模式”即可直接修改数值')}
                  </span>
                </span>
              </div>

              <table className="w-full text-[11px] border-collapse tabular-nums">
                <thead>
                  <tr className="bg-slate-100 text-slate-700 border-b border-slate-300">
                    <th className="py-1.5 px-2 text-left font-bold border-r border-slate-200 whitespace-nowrap">Line</th>
                    <th className="py-1.5 px-2 text-left font-bold border-r border-slate-200 whitespace-nowrap">Group</th>
                    <th className="py-1.5 px-2 text-left font-bold border-r border-slate-300 whitespace-nowrap">Category</th>
                    {summary.dayPoints.map(d => (
                      <th
                        key={d.day}
                        className="py-1 px-1.5 text-center font-bold border-r border-slate-200 whitespace-nowrap min-w-[42px]"
                      >
                        <div>{d.day}</div>
                        <div className="text-[9px] font-medium text-slate-500">{d.weekday}</div>
                      </th>
                    ))}
                    <th className="py-1.5 px-2 text-right font-bold bg-slate-100 text-[#0070c0] border-r border-slate-200 whitespace-nowrap">
                      {t('เฉลี่ย (AVG)', 'AVG', '日均')}
                    </th>
                    <th className="py-1.5 px-2 text-right font-bold bg-slate-100 text-slate-900 whitespace-nowrap">
                      {t('รวม (SUM)', 'SUM', '合计')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {(
                    [
                      ...(scopeLine !== 'lineB'
                        ? [
                            { line: 'lineA' as const, lineLabel: 'Line A', group: 'Manpower', cat: 'STD', field: 'manpowerStd' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.manpowerStd, editable: true, avg: summary.aMpStdAvg.toFixed(0), sum: Math.round(summary.aMpStdAvg * summary.aActiveDays).toLocaleString(), tone: 'neutral' },
                            { line: 'lineA' as const, lineLabel: '', group: '', cat: 'Actual', field: 'manpowerAct' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.manpowerAct, editable: true, avg: summary.aMpActAvg.toFixed(1), sum: Math.round(summary.aMpActAvg * summary.aActiveDays).toLocaleString(), tone: 'bold' },
                            { line: 'lineA' as const, lineLabel: '', group: '', cat: 'Diff', field: null, compute: (r: StandardCapacityDayRecord) => r.lineA.manpowerStd - r.lineA.manpowerAct, editable: false, avg: summary.aMpDiffAvg.toFixed(1), sum: Math.round(summary.aMpDiffAvg * summary.aActiveDays).toLocaleString(), tone: 'diff' },
                            { line: 'lineA' as const, lineLabel: '', group: 'Output', cat: 'Target', field: 'outputTarget' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.outputTarget, editable: true, avg: Math.round(summary.aOutTgtAvg).toLocaleString(), sum: summary.aOutTgtSum.toLocaleString(), tone: 'neutral' },
                            { line: 'lineA' as const, lineLabel: '', group: '', cat: 'Act', field: 'outputAct' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.outputAct, editable: true, avg: Math.round(summary.aOutActAvg).toLocaleString(), sum: summary.aOutActSum.toLocaleString(), tone: 'bold' },
                            { line: 'lineA' as const, lineLabel: '', group: '', cat: 'Gap', field: null, compute: (r: StandardCapacityDayRecord) => r.lineA.outputAct - r.lineA.outputTarget, editable: false, avg: Math.round(summary.aOutGapAvg).toLocaleString(), sum: summary.aOutGapSum.toLocaleString(), tone: 'diff' },
                            { line: 'lineA' as const, lineLabel: '', group: 'Time', cat: 'Work Time', field: 'workTime' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.workTime, editable: true, avg: summary.aWtAvg.toFixed(1), sum: summary.aWtSum.toLocaleString(), tone: 'neutral' },
                            { line: 'lineA' as const, lineLabel: '', group: 'UPH', cat: 'Target', field: 'uphTarget' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.uphTarget, editable: true, avg: Math.round(summary.aUphTgtAvg).toLocaleString(), sum: '-', tone: 'neutral' },
                            { line: 'lineA' as const, lineLabel: '', group: '', cat: 'Actual', field: 'uphAct' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.uphAct, editable: true, avg: summary.aUphActDailyAvg.toFixed(1), sum: `Wtd ${summary.aUphWeighted.toFixed(1)}`, tone: 'bold' },
                            { line: 'lineA' as const, lineLabel: '', group: '', cat: 'Diff', field: 'uphDiff' as const, compute: (r: StandardCapacityDayRecord) => r.lineA.uphDiff, editable: true, avg: summary.aUphDiffAvg.toFixed(1), sum: `${summary.aUphEffPct.toFixed(1)}%`, tone: 'diff' },
                          ]
                        : []),
                      ...(scopeLine !== 'lineA'
                        ? [
                            { line: 'lineB' as const, lineLabel: 'Line B', group: 'Manpower', cat: 'STD', field: 'manpowerStd' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.manpowerStd, editable: true, avg: summary.bMpStdAvg.toFixed(0), sum: Math.round(summary.bMpStdAvg * summary.bActiveDays).toLocaleString(), tone: 'neutral' },
                            { line: 'lineB' as const, lineLabel: '', group: '', cat: 'Actual', field: 'manpowerAct' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.manpowerAct, editable: true, avg: summary.bMpActAvg.toFixed(1), sum: Math.round(summary.bMpActAvg * summary.bActiveDays).toLocaleString(), tone: 'bold' },
                            { line: 'lineB' as const, lineLabel: '', group: '', cat: 'Diff', field: null, compute: (r: StandardCapacityDayRecord) => r.lineB.manpowerStd - r.lineB.manpowerAct, editable: false, avg: summary.bMpDiffAvg.toFixed(1), sum: Math.round(summary.bMpDiffAvg * summary.bActiveDays).toLocaleString(), tone: 'diff' },
                            { line: 'lineB' as const, lineLabel: '', group: 'Output', cat: 'Target', field: 'outputTarget' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.outputTarget, editable: true, avg: Math.round(summary.bOutTgtAvg).toLocaleString(), sum: summary.bOutTgtSum.toLocaleString(), tone: 'neutral' },
                            { line: 'lineB' as const, lineLabel: '', group: '', cat: 'Act', field: 'outputAct' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.outputAct, editable: true, avg: Math.round(summary.bOutActAvg).toLocaleString(), sum: summary.bOutActSum.toLocaleString(), tone: 'bold' },
                            { line: 'lineB' as const, lineLabel: '', group: '', cat: 'Gap', field: null, compute: (r: StandardCapacityDayRecord) => r.lineB.outputAct - r.lineB.outputTarget, editable: false, avg: Math.round(summary.bOutGapAvg).toLocaleString(), sum: summary.bOutGapSum.toLocaleString(), tone: 'diff' },
                            { line: 'lineB' as const, lineLabel: '', group: 'Time', cat: 'Work Time', field: 'workTime' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.workTime, editable: true, avg: summary.bWtAvg.toFixed(1), sum: summary.bWtSum.toLocaleString(), tone: 'neutral' },
                            { line: 'lineB' as const, lineLabel: '', group: 'UPH', cat: 'Target', field: 'uphTarget' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.uphTarget, editable: true, avg: Math.round(summary.bUphTgtAvg).toLocaleString(), sum: '-', tone: 'neutral' },
                            { line: 'lineB' as const, lineLabel: '', group: '', cat: 'Actual', field: 'uphAct' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.uphAct, editable: true, avg: summary.bUphActDailyAvg.toFixed(1), sum: `Wtd ${summary.bUphWeighted.toFixed(1)}`, tone: 'bold' },
                            { line: 'lineB' as const, lineLabel: '', group: '', cat: 'Diff', field: 'uphDiff' as const, compute: (r: StandardCapacityDayRecord) => r.lineB.uphDiff, editable: true, avg: summary.bUphDiffAvg.toFixed(1), sum: `${summary.bUphEffPct.toFixed(1)}%`, tone: 'diff' },
                          ]
                        : []),
                    ]
                  ).map((rowDef, rIdx) => (
                    <tr
                      key={`${rowDef.line}-${rowDef.group}-${rowDef.cat}-${rIdx}`}
                      className={rowDef.tone === 'bold' ? 'bg-slate-50/80' : 'bg-white hover:bg-slate-50/50'}
                    >
                      <td className="py-1 px-2 font-bold text-slate-900 border-r border-slate-200 whitespace-nowrap">
                        {rowDef.lineLabel}
                      </td>
                      <td className="py-1 px-2 font-semibold text-slate-700 border-r border-slate-200 whitespace-nowrap">
                        {rowDef.group}
                      </td>
                      <td className="py-1 px-2 font-medium text-slate-600 border-r border-slate-300 whitespace-nowrap">
                        {rowDef.cat}
                      </td>
                      {summary.dayPoints.map((d, dIdx) => {
                        const val = rowDef.compute(d);
                        const isEditing =
                          editingCell &&
                          editingCell.dayIdx === dIdx &&
                          editingCell.line === rowDef.line &&
                          editingCell.field === rowDef.field;

                        const valColor =
                          rowDef.tone === 'diff'
                            ? val > 0
                              ? 'text-emerald-700 font-semibold'
                              : val < 0
                                ? 'text-rose-700 font-semibold'
                                : 'text-slate-600'
                            : rowDef.tone === 'bold'
                              ? 'text-slate-900 font-semibold'
                              : 'text-slate-600';

                        return (
                          <td
                            key={d.day}
                            onClick={() => {
                              if (isEditMode && rowDef.editable && rowDef.field) {
                                setEditingCell({
                                  dayIdx: dIdx,
                                  line: rowDef.line,
                                  field: rowDef.field,
                                  val: String(val),
                                });
                              }
                            }}
                            className={`py-1 px-1.5 text-right border-r border-slate-100 ${valColor} ${
                              isEditMode && rowDef.editable ? 'cursor-pointer hover:bg-sky-50' : ''
                            }`}
                          >
                            {isEditing ? (
                              <input
                                type="number"
                                autoFocus
                                value={editingCell.val}
                                onChange={e => setEditingCell({ ...editingCell, val: e.target.value })}
                                onBlur={handleSaveCell}
                                onKeyDown={e => {
                                  if (e.key === 'Enter') handleSaveCell();
                                  if (e.key === 'Escape') setEditingCell(null);
                                }}
                                className="w-12 text-right bg-white border border-[#0070c0] rounded px-1 py-0 text-slate-900 outline-none"
                              />
                            ) : (
                              val.toLocaleString()
                            )}
                          </td>
                        );
                      })}
                      <td className="py-1 px-2 text-right font-bold text-[#0070c0] bg-slate-50 border-r border-slate-200 whitespace-nowrap">
                        {rowDef.avg}
                      </td>
                      <td className="py-1 px-2 text-right font-bold text-slate-900 bg-slate-100 whitespace-nowrap">
                        {rowDef.sum}
                      </td>
                    </tr>
                  ))}

                  {/* SUM Output Row */}
                  <tr className="bg-slate-900 text-white font-bold border-t-2 border-slate-300">
                    <td colSpan={3} className="py-1.5 px-2 border-r border-slate-700 whitespace-nowrap">
                      SUM Output (Line A + Line B)
                    </td>
                    {summary.dayPoints.map(d => (
                      <td
                        key={d.day}
                        className="py-1.5 px-1.5 text-right border-r border-slate-700 whitespace-nowrap"
                      >
                        {(scopeLine === 'lineA'
                          ? d.lineA.outputAct
                          : scopeLine === 'lineB'
                            ? d.lineB.outputAct
                            : d.sumAct
                        ).toLocaleString()}
                      </td>
                    ))}
                    <td className="py-1.5 px-2 text-right bg-slate-800 text-sky-300 border-r border-slate-700 whitespace-nowrap">
                      {Math.round(
                        scopeLine === 'lineA'
                          ? summary.aOutActAvg
                          : scopeLine === 'lineB'
                            ? summary.bOutActAvg
                            : summary.cOutActAvg
                      ).toLocaleString()}
                    </td>
                    <td className="py-1.5 px-2 text-right bg-slate-800 text-emerald-300 whitespace-nowrap">
                      {(scopeLine === 'lineA'
                        ? summary.aOutActSum
                        : scopeLine === 'lineB'
                          ? summary.bOutActSum
                          : summary.cOutActSum
                      ).toLocaleString()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          )}
        </>
      ) : null}
    </section>
  );
};
