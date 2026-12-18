/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useState } from 'react';
import {
  ActionItem,
  ActiveSheetTab,
  DayColumn,
  LineIdleSheetData,
  LineOECData,
  MonthlyEfficiencyRow,
  UpphSheetData,
} from '../types/oec';
import { useAppPreferences } from '../contexts/AppPreferencesContext';
import {
  calculateDailyActUpph,
  getLineDefaultsForMonth,
  UPPH_DEFAULT_TARGETS,
} from '../utils/upphCalculator';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Clock,
  Copy,
  Download,
  TrendingDown,
  TrendingUp,
  Users,
  Zap,
} from 'lucide-react';
import * as XLSX from 'xlsx';

interface DailyEfficiencySummarySectionProps {
  days: DayColumn[];
  lines: LineOECData[];
  activePeriodKey: string;
  activePeriodLabel: string;
  plantName?: string;
  selectedProdLine?: string;
  upphSheet: UpphSheetData;
  lineIdleSheet: LineIdleSheetData;
  monthlyEfficiency: MonthlyEfficiencyRow[];
  actionItems: ActionItem[];
  onNavigateToSheet?: (tab: ActiveSheetTab) => void;
  defaultExpanded?: boolean;
}

type DayStatusKey = 'exceed' | 'on_track' | 'watch' | 'behind' | 'unplanned' | 'idle';

interface DailySnapshotRecord {
  day: number;
  weekday: string;
  dateStr: string;
  // Line A
  aPlan: number;
  aAct: number;
  aGap: number;
  aWt: number;
  aUph: number;
  aAchievePct: number;
  aAttendance: number;
  aUpph: number | null;
  aTargetUpph: number;
  // Line B
  bPlan: number;
  bAct: number;
  bGap: number;
  bWt: number;
  bUph: number;
  bAchievePct: number;
  bAttendance: number;
  bUpph: number | null;
  bTargetUpph: number;
  // Focused Scope (Combined or selected line)
  plan: number;
  act: number;
  gap: number;
  wt: number;
  uph: number;
  achievePct: number;
  attendance: number;
  upph: number | null;
  targetUpph: number;
  targetUphLine: number;
  // Share & activity
  aSharePct: number;
  bSharePct: number;
  hasActivity: boolean;
  status: DayStatusKey;
}

export const DailyEfficiencySummarySection: React.FC<DailyEfficiencySummarySectionProps> = ({
  days,
  lines,
  activePeriodKey,
  activePeriodLabel,
  plantName = 'HTC Ref(泰国冰箱)',
  selectedProdLine = 'All',
  upphSheet,
  lineIdleSheet,
  monthlyEfficiency,
  actionItems,
  onNavigateToSheet,
  defaultExpanded = true,
}) => {
  const { language, t } = useAppPreferences();
  const [isExpanded, setIsExpanded] = useState<boolean>(defaultExpanded);
  const [scopeLine, setScopeLine] = useState<'all' | 'lineA' | 'lineB'>('all');
  const [viewMode, setViewMode] = useState<'day' | 'month'>('day');
  const [copied, setCopied] = useState<boolean>(false);

  // Synchronize external global line filter if user narrows it at Header
  useEffect(() => {
    const low = selectedProdLine.toLowerCase();
    if (low.includes('line a') || low === 'a') {
      setScopeLine('lineA');
    } else if (low.includes('line b') || low === 'b') {
      setScopeLine('lineB');
    } else {
      setScopeLine('all');
    }
  }, [selectedProdLine]);

  // Identify Line A & Line B from current lines
  const lineA = useMemo(
    () => lines.find(l => l.prodLine.toLowerCase().includes('a')) || lines[0] || null,
    [lines]
  );
  const lineB = useMemo(
    () =>
      lines.find(l => l.prodLine.toLowerCase().includes('b')) ||
      (lines.length > 1 ? lines[1] : null),
    [lines]
  );

  // Resolve target UPH benchmarks from active monthlyEfficiency row
  const monthTargets = useMemo(() => {
    const row = monthlyEfficiency.find(m => m.month === activePeriodKey);
    const aTgt = row?.lineATargetUph && row.lineATargetUph > 0 ? row.lineATargetUph : 110;
    const bTgt = row?.lineBTargetUph && row.lineBTargetUph > 0 ? row.lineBTargetUph : 100;
    const combinedTgt = Math.round((aTgt + bTgt) / 2);
    return { aTgt, bTgt, combinedTgt };
  }, [monthlyEfficiency, activePeriodKey]);

  // Resolve UPPH lines for the active period
  const periodUpphLines = useMemo(() => {
    const matrix = upphSheet.periodMatrices?.[activePeriodKey];
    if (matrix?.lines?.length) return matrix.lines;
    if (upphSheet.activeMonth === activePeriodKey && upphSheet.lines?.length) {
      return upphSheet.lines;
    }
    return [];
  }, [upphSheet, activePeriodKey]);

  const upphLineA = useMemo(
    () => periodUpphLines.find(l => l.prodLine.toLowerCase().includes('a')),
    [periodUpphLines]
  );
  const upphLineB = useMemo(
    () => periodUpphLines.find(l => l.prodLine.toLowerCase().includes('b')),
    [periodUpphLines]
  );

  const defaultsA = useMemo(
    () => getLineDefaultsForMonth(activePeriodKey, 'Line A'),
    [activePeriodKey]
  );
  const defaultsB = useMemo(
    () => getLineDefaultsForMonth(activePeriodKey, 'Line B'),
    [activePeriodKey]
  );

  // Build full daily records across every day in `days`
  const dailyRecords: DailySnapshotRecord[] = useMemo(() => {
    const sortedDays = [...days].sort((a, b) => a.day - b.day);
    return sortedDays.map(d => {
      const aPlan = Number(lineA?.planning[d.day] ?? 0);
      const aAct = Number(lineA?.act[d.day] ?? 0);
      const aGap = aAct - aPlan;
      const aWt = Number(lineA?.workTime[d.day] ?? 0);
      const aUph = aWt > 0 ? Math.round(aAct / aWt) : 0;
      const aAchievePct = aPlan > 0 ? (aAct / aPlan) * 100 : aAct > 0 ? 100 : 0;

      const bPlan = Number(lineB?.planning[d.day] ?? 0);
      const bAct = Number(lineB?.act[d.day] ?? 0);
      const bGap = bAct - bPlan;
      const bWt = Number(lineB?.workTime[d.day] ?? 0);
      const bUph = bWt > 0 ? Math.round(bAct / bWt) : 0;
      const bAchievePct = bPlan > 0 ? (bAct / bPlan) * 100 : bAct > 0 ? 100 : 0;

      const rawAttA = Number(upphLineA?.attendance?.[d.day] ?? 0);
      const rawAttB = Number(upphLineB?.attendance?.[d.day] ?? 0);
      const aAttendance =
        rawAttA > 0 ? rawAttA : aAct > 0 || aWt > 0 ? defaultsA.attendance : 0;
      const bAttendance =
        rawAttB > 0 ? rawAttB : bAct > 0 || bWt > 0 ? defaultsB.attendance : 0;

      const aTargetUpph =
        Number(upphLineA?.targetUpph?.[d.day] ?? 0) ||
        defaultsA.targetUpph ||
        UPPH_DEFAULT_TARGETS.lineA;
      const bTargetUpph =
        Number(upphLineB?.targetUpph?.[d.day] ?? 0) ||
        defaultsB.targetUpph ||
        UPPH_DEFAULT_TARGETS.lineB;

      const aUpph = calculateDailyActUpph(aAct, aAttendance);
      const bUpph = calculateDailyActUpph(bAct, bAttendance);

      let plan = aPlan + bPlan;
      let act = aAct + bAct;
      let wt = aWt + bWt;
      let attendance = aAttendance + bAttendance;
      let targetUpph = UPPH_DEFAULT_TARGETS.factory;
      let targetUphLine = monthTargets.combinedTgt;

      if (scopeLine === 'lineA') {
        plan = aPlan;
        act = aAct;
        wt = aWt;
        attendance = aAttendance;
        targetUpph = aTargetUpph;
        targetUphLine = monthTargets.aTgt;
      } else if (scopeLine === 'lineB') {
        plan = bPlan;
        act = bAct;
        wt = bWt;
        attendance = bAttendance;
        targetUpph = bTargetUpph;
        targetUphLine = monthTargets.bTgt;
      } else if (aAttendance > 0 && bAttendance > 0) {
        targetUpph = Number(
          ((aTargetUpph * aAttendance + bTargetUpph * bAttendance) / attendance).toFixed(1)
        );
      }

      const gap = act - plan;
      const uph = wt > 0 ? Math.round(act / wt) : 0;
      const achievePct = plan > 0 ? (act / plan) * 100 : act > 0 ? 100 : 0;
      const upph = calculateDailyActUpph(act, attendance);
      const totalActBoth = aAct + bAct;
      const aSharePct = totalActBoth > 0 ? (aAct / totalActBoth) * 100 : 0;
      const bSharePct = totalActBoth > 0 ? (bAct / totalActBoth) * 100 : 0;

      const hasActivity = plan > 0 || act > 0 || wt > 0;

      let status: DayStatusKey = 'idle';
      if (!hasActivity) {
        status = 'idle';
      } else if (plan === 0 && act > 0) {
        status = 'unplanned';
      } else if (achievePct >= 105) {
        status = 'exceed';
      } else if (achievePct >= 100) {
        status = 'on_track';
      } else if (achievePct >= 90) {
        status = 'watch';
      } else {
        status = 'behind';
      }

      const [yearStr, monthStr] = activePeriodKey.split('-');
      const dateStr =
        d.dateStr ||
        `${yearStr || '2026'}-${(monthStr || '01').padStart(2, '0')}-${String(d.day).padStart(2, '0')}`;

      return {
        day: d.day,
        weekday: d.weekday,
        dateStr,
        aPlan,
        aAct,
        aGap,
        aWt,
        aUph,
        aAchievePct,
        aAttendance,
        aUpph,
        aTargetUpph,
        bPlan,
        bAct,
        bGap,
        bWt,
        bUph,
        bAchievePct,
        bAttendance,
        bUpph,
        bTargetUpph,
        plan,
        act,
        gap,
        wt,
        uph,
        achievePct,
        attendance,
        upph,
        targetUpph,
        targetUphLine,
        aSharePct,
        bSharePct,
        hasActivity,
        status,
      };
    });
  }, [
    days,
    lineA,
    lineB,
    upphLineA,
    upphLineB,
    defaultsA,
    defaultsB,
    scopeLine,
    monthTargets,
    activePeriodKey,
  ]);

  // Latest active day as default selection
  const latestActiveDay = useMemo(() => {
    const withAct = dailyRecords.filter(r => r.act > 0);
    if (withAct.length > 0) return withAct[withAct.length - 1].day;
    const withActivity = dailyRecords.filter(r => r.hasActivity);
    if (withActivity.length > 0) return withActivity[withActivity.length - 1].day;
    return dailyRecords[0]?.day ?? 1;
  }, [dailyRecords]);

  const [selectedDay, setSelectedDay] = useState<number>(latestActiveDay);

  // Reset selectedDay whenever period or available days change significantly
  useEffect(() => {
    setSelectedDay(latestActiveDay);
  }, [activePeriodKey, latestActiveDay]);

  const activeDayIndex = useMemo(() => {
    const idx = dailyRecords.findIndex(r => r.day === selectedDay);
    return idx >= 0 ? idx : Math.max(0, dailyRecords.length - 1);
  }, [dailyRecords, selectedDay]);

  const currentRecord = dailyRecords[activeDayIndex] || null;

  // Previous working day with Actual > 0 for DoD delta
  const prevWorkingRecord = useMemo(() => {
    for (let i = activeDayIndex - 1; i >= 0; i--) {
      if (dailyRecords[i].act > 0 || dailyRecords[i].plan > 0) {
        return dailyRecords[i];
      }
    }
    return null;
  }, [dailyRecords, activeDayIndex]);

  // Month-level daily rhythm & benchmarks
  const monthStats = useMemo(() => {
    const activeRows = dailyRecords.filter(r => r.hasActivity);
    const prodRows = dailyRecords.filter(r => r.act > 0);
    const passCount = activeRows.filter(
      r => r.status === 'exceed' || r.status === 'on_track' || r.status === 'unplanned'
    ).length;
    const watchCount = activeRows.filter(r => r.status === 'watch').length;
    const behindCount = activeRows.filter(r => r.status === 'behind').length;

    const sumPlan = activeRows.reduce((s, r) => s + r.plan, 0);
    const sumAct = activeRows.reduce((s, r) => s + r.act, 0);
    const sumWt = activeRows.reduce((s, r) => s + r.wt, 0);
    const sumGap = sumAct - sumPlan;
    const avgPlan = activeRows.length > 0 ? sumPlan / activeRows.length : 0;
    const avgAct = prodRows.length > 0 ? sumAct / prodRows.length : 0;
    const avgUph = sumWt > 0 ? Math.round(sumAct / sumWt) : 0;
    const avgWt = prodRows.length > 0 ? sumWt / prodRows.length : 0;

    const totalAttSum = prodRows.reduce((s, r) => s + r.attendance, 0);
    const avgAttendance = prodRows.length > 0 ? Math.round(totalAttSum / prodRows.length) : 0;
    const avgUpph = totalAttSum > 0 ? Number((sumAct / totalAttSum).toFixed(2)) : null;

    // Line-specific month sums
    const aSumPlan = activeRows.reduce((s, r) => s + r.aPlan, 0);
    const aSumAct = activeRows.reduce((s, r) => s + r.aAct, 0);
    const aSumWt = activeRows.reduce((s, r) => s + r.aWt, 0);
    const aProdRows = dailyRecords.filter(r => r.aAct > 0);
    const aAttSum = aProdRows.reduce((s, r) => s + r.aAttendance, 0);

    const bSumPlan = activeRows.reduce((s, r) => s + r.bPlan, 0);
    const bSumAct = activeRows.reduce((s, r) => s + r.bAct, 0);
    const bSumWt = activeRows.reduce((s, r) => s + r.bWt, 0);
    const bProdRows = dailyRecords.filter(r => r.bAct > 0);
    const bAttSum = bProdRows.reduce((s, r) => s + r.bAttendance, 0);

    const peakActDay =
      prodRows.length > 0
        ? prodRows.reduce((best, r) => (r.act > best.act ? r : best), prodRows[0])
        : null;
    const lowestActDay =
      prodRows.length > 0
        ? prodRows.reduce((worst, r) => (r.act < worst.act ? r : worst), prodRows[0])
        : null;
    const peakUphDay =
      prodRows.length > 0
        ? prodRows.reduce((best, r) => (r.uph > best.uph ? r : best), prodRows[0])
        : null;
    const worstGapDay =
      activeRows.length > 0
        ? activeRows.reduce((worst, r) => (r.gap < worst.gap ? r : worst), activeRows[0])
        : null;

    return {
      workingDaysCount: activeRows.length,
      prodDaysCount: prodRows.length,
      passCount,
      watchCount,
      behindCount,
      winRatePct: activeRows.length > 0 ? (passCount / activeRows.length) * 100 : 0,
      sumPlan,
      sumAct,
      sumGap,
      sumWt,
      avgPlan,
      avgAct,
      avgUph,
      avgWt,
      avgAttendance,
      avgUpph,
      achievePct: sumPlan > 0 ? (sumAct / sumPlan) * 100 : 0,
      aSumPlan,
      aSumAct,
      aSumGap: aSumAct - aSumPlan,
      aSumWt,
      aAvgUph: aSumWt > 0 ? Math.round(aSumAct / aSumWt) : 0,
      aAvgAtt: aProdRows.length > 0 ? Math.round(aAttSum / aProdRows.length) : 0,
      aAvgUpph: aAttSum > 0 ? Number((aSumAct / aAttSum).toFixed(2)) : null,
      bSumPlan,
      bSumAct,
      bSumGap: bSumAct - bSumPlan,
      bSumWt,
      bAvgUph: bSumWt > 0 ? Math.round(bSumAct / bSumWt) : 0,
      bAvgAtt: bProdRows.length > 0 ? Math.round(bAttSum / bProdRows.length) : 0,
      bAvgUpph: bAttSum > 0 ? Number((bSumAct / bAttSum).toFixed(2)) : null,
      peakActDay,
      lowestActDay,
      peakUphDay,
      worstGapDay,
    };
  }, [dailyRecords]);

  // Match Line Idle daily row (if recorded for the exact date, e.g. '2026/10/1') OR fallback to monthly trend benchmark
  const idleContext = useMemo(() => {
    const [yearStr, monthStr] = activePeriodKey.split('-');
    const targetM = Number(monthStr || '1');
    const targetY = Number(yearStr || '2026');
    const matchedDaily = currentRecord
      ? lineIdleSheet.dailyRows.find(row => {
          const clean = row.date.replace(/-/g, '/').trim();
          const parts = clean.split('/');
          if (parts.length !== 3) return false;
          const ry = Number(parts[0]);
          const rm = Number(parts[1]);
          const rd = Number(parts[2]);
          return ry === targetY && rm === targetM && rd === currentRecord.day;
        })
      : undefined;

    const monthlyTrend = lineIdleSheet.monthlyTrends.find(m => m.month === activePeriodKey);
    const openActions = actionItems.filter(a => a.status !== 'Resolved').length;

    return {
      matchedDaily,
      monthlyTrend,
      targets: lineIdleSheet.targets,
      openActions,
    };
  }, [lineIdleSheet, activePeriodKey, currentRecord, actionItems]);

  // Helper to get human-readable verdict labels
  const getStatusMeta = (status: DayStatusKey) => {
    switch (status) {
      case 'exceed':
        return {
          label: t('ทำได้เกินแผนเด่นมาก', 'Strong Exceed', '大幅超产'),
          shortLabel: t('เกินแผน', 'Exceeded', '超额'),
          textCls: 'text-emerald-700',
          surfaceCls: 'bg-emerald-50 border-emerald-200',
          barCls: 'bg-emerald-600',
          Icon: CheckCircle2,
        };
      case 'on_track':
        return {
          label: t('บรรลุตามแผนผลิต', 'On Plan', '达标'),
          shortLabel: t('เข้าเป้า', 'On Plan', '达标'),
          textCls: 'text-emerald-700',
          surfaceCls: 'bg-emerald-50 border-emerald-200',
          barCls: 'bg-emerald-500',
          Icon: CheckCircle2,
        };
      case 'watch':
        return {
          label: t('ใกล้เคียงแผน (90–99.9%)', 'Near Target (90–99.9%)', '接近计划 (90–99.9%)'),
          shortLabel: t('เฝ้าระวัง', 'Watch', '关注'),
          textCls: 'text-amber-700',
          surfaceCls: 'bg-amber-50 border-amber-200',
          barCls: 'bg-amber-500',
          Icon: AlertTriangle,
        };
      case 'behind':
        return {
          label: t('ต่ำกว่าแผน (<90%) — ต้องติดตาม', 'Behind Plan (<90%)', '低于计划 (<90%)'),
          shortLabel: t('ต่ำกว่าแผน', 'Behind', '滞后'),
          textCls: 'text-rose-700',
          surfaceCls: 'bg-rose-50 border-rose-200',
          barCls: 'bg-rose-600',
          Icon: AlertCircle,
        };
      case 'unplanned':
        return {
          label: t('ผลิตเสริมนอกแผน / วันหยุด OT', 'Unplanned / OT Output', '计划外加班产出'),
          shortLabel: t('นอกแผน/OT', 'Extra OT', '加班'),
          textCls: 'text-sky-700',
          surfaceCls: 'bg-sky-50 border-sky-200',
          barCls: 'bg-sky-500',
          Icon: Zap,
        };
      default:
        return {
          label: t('ไม่มีแผน / วันหยุดผลิต', 'No Plan / Non-Working', '无计划 / 停产日'),
          shortLabel: t('หยุดผลิต', 'Off', '休'),
          textCls: 'text-slate-500',
          surfaceCls: 'bg-slate-50 border-slate-200',
          barCls: 'bg-slate-300',
          Icon: Clock,
        };
    }
  };

  // Multi-Dimensional Executive Narrative Generator (Dynamic TH / EN / ZH)
  const narrativeLines = useMemo(() => {
    if (viewMode === 'month') {
      const mStatus: DayStatusKey =
        monthStats.achievePct >= 100
          ? 'on_track'
          : monthStats.achievePct >= 90
            ? 'watch'
            : 'behind';
      const meta = getStatusMeta(mStatus);
      const driverLine =
        monthStats.aSumGap >= monthStats.bSumGap
          ? t(
              `Line A ทำได้ ${monthStats.aSumAct.toLocaleString()} ตัว (Gap ${monthStats.aSumGap >= 0 ? '+' : ''}${monthStats.aSumGap.toLocaleString()}) โดดเด่นกว่า Line B (${monthStats.bSumAct.toLocaleString()} ตัว · Gap ${monthStats.bSumGap >= 0 ? '+' : ''}${monthStats.bSumGap.toLocaleString()})`,
              `Line A produced ${monthStats.aSumAct.toLocaleString()} pcs (${monthStats.aSumGap >= 0 ? '+' : ''}${monthStats.aSumGap.toLocaleString()}), outperforming Line B (${monthStats.bSumAct.toLocaleString()} pcs · ${monthStats.bSumGap >= 0 ? '+' : ''}${monthStats.bSumGap.toLocaleString()}).`,
              `Line A 产出 ${monthStats.aSumAct.toLocaleString()} 台 (${monthStats.aSumGap >= 0 ? '+' : ''}${monthStats.aSumGap.toLocaleString()}) 领先于 Line B (${monthStats.bSumAct.toLocaleString()} 台 · ${monthStats.bSumGap >= 0 ? '+' : ''}${monthStats.bSumGap.toLocaleString()})。`
            )
          : t(
              `Line B ทำได้ ${monthStats.bSumAct.toLocaleString()} ตัว (Gap ${monthStats.bSumGap >= 0 ? '+' : ''}${monthStats.bSumGap.toLocaleString()}) แข็งแกร่งกว่า Line A (${monthStats.aSumAct.toLocaleString()} ตัว · Gap ${monthStats.aSumGap >= 0 ? '+' : ''}${monthStats.aSumGap.toLocaleString()})`,
              `Line B produced ${monthStats.bSumAct.toLocaleString()} pcs (${monthStats.bSumGap >= 0 ? '+' : ''}${monthStats.bSumGap.toLocaleString()}), leading Line A (${monthStats.aSumAct.toLocaleString()} pcs · ${monthStats.aSumGap >= 0 ? '+' : ''}${monthStats.aSumGap.toLocaleString()}).`,
              `Line B 产出 ${monthStats.bSumAct.toLocaleString()} 台 (${monthStats.bSumGap >= 0 ? '+' : ''}${monthStats.bSumGap.toLocaleString()}) 领先于 Line A (${monthStats.aSumAct.toLocaleString()} 台 · ${monthStats.aSumGap >= 0 ? '+' : ''}${monthStats.aSumGap.toLocaleString()})。`
            );

      const headline = t(
        `ภาพรวมรายวันทั้งเดือน ${activePeriodLabel}: ผลิตสะสม ${monthStats.sumAct.toLocaleString()} จากแผน ${monthStats.sumPlan.toLocaleString()} ตัว (${monthStats.achievePct.toFixed(1)}%) เฉลี่ย ${Math.round(monthStats.avgAct).toLocaleString()} ตัว/วัน (${monthStats.passCount}/${monthStats.workingDaysCount} วันเข้าเป้า)`,
        `Monthly Daily Rhythm (${activePeriodLabel}): ${monthStats.sumAct.toLocaleString()} of ${monthStats.sumPlan.toLocaleString()} planned units (${monthStats.achievePct.toFixed(1)}%), averaging ${Math.round(monthStats.avgAct).toLocaleString()} pcs/day (${monthStats.passCount}/${monthStats.workingDaysCount} days on/above plan).`,
        `${activePeriodLabel} 全月每日节奏总结：累计产出 ${monthStats.sumAct.toLocaleString()} 台 / 计划 ${monthStats.sumPlan.toLocaleString()} 台 (${monthStats.achievePct.toFixed(1)}%)，日均 ${Math.round(monthStats.avgAct).toLocaleString()} 台 (${monthStats.passCount}/${monthStats.workingDaysCount} 天达标)。`
      );

      const speedAndLabor = t(
        `ด้านความเร็วและกำลังคน: UPH เฉลี่ยรวม ${monthStats.avgUph} ตัว/ชม. (Line A ${monthStats.aAvgUph} vs เป้า ${monthTargets.aTgt} · Line B ${monthStats.bAvgUph} vs เป้า ${monthTargets.bTgt}) และ UPPH เฉลี่ย ${monthStats.avgUpph !== null ? monthStats.avgUpph.toFixed(2) : '-'} ตัว/คน (${monthStats.avgAttendance} คน/วัน)`,
        `Speed & Labor: Avg Factory UPH ${monthStats.avgUph} (Line A ${monthStats.aAvgUph} vs ${monthTargets.aTgt} · Line B ${monthStats.bAvgUph} vs ${monthTargets.bTgt}), Avg UPPH ${monthStats.avgUpph !== null ? monthStats.avgUpph.toFixed(2) : '-'} pcs/person (${monthStats.avgAttendance} staff/day).`,
        `速率与人效：平均总 UPH ${monthStats.avgUph} (A线 ${monthStats.aAvgUph} vs ${monthTargets.aTgt} · B线 ${monthStats.bAvgUph} vs ${monthTargets.bTgt})，平均 UPPH ${monthStats.avgUpph !== null ? monthStats.avgUpph.toFixed(2) : '-'} 台/人 (${monthStats.avgAttendance} 人/天)。`
      );

      const peakText = monthStats.peakActDay
        ? t(
            `วันที่พีคสุดคือวันที่ ${monthStats.peakActDay.day} (${monthStats.peakActDay.weekday}) ทำได้ ${monthStats.peakActDay.act.toLocaleString()} ตัว (UPH ${monthStats.peakActDay.uph}) · วันที่ต่ำสุดคือวันที่ ${monthStats.lowestActDay?.day ?? '-'} (${monthStats.lowestActDay?.act.toLocaleString() ?? 0} ตัว)`,
            `Peak day: Day ${monthStats.peakActDay.day} (${monthStats.peakActDay.weekday}) at ${monthStats.peakActDay.act.toLocaleString()} pcs (${monthStats.peakActDay.uph} UPH) · Lowest: Day ${monthStats.lowestActDay?.day ?? '-'} (${monthStats.lowestActDay?.act.toLocaleString() ?? 0} pcs).`,
            `峰值日为 ${monthStats.peakActDay.day} 日 (${monthStats.peakActDay.weekday}) 产出 ${monthStats.peakActDay.act.toLocaleString()} 台 (${monthStats.peakActDay.uph} UPH) · 最低为 ${monthStats.lowestActDay?.day ?? '-'} 日 (${monthStats.lowestActDay?.act.toLocaleString() ?? 0} 台)。`
          )
        : '';

      return { statusMeta: meta, headline, bullets: [driverLine, speedAndLabor, peakText].filter(Boolean) };
    }

    // Single-Day Multi-Dimensional Synthesis
    if (!currentRecord) {
      return {
        statusMeta: getStatusMeta('idle'),
        headline: t('ไม่พบข้อมูลรายวันในช่วงเวลานี้', 'No daily records for this period.', '当前期间暂无每日数据。'),
        bullets: [],
      };
    }

    const meta = getStatusMeta(currentRecord.status);
    const vsAvgPct =
      monthStats.avgAct > 0 ? ((currentRecord.act - monthStats.avgAct) / monthStats.avgAct) * 100 : 0;
    const vsPrevPct =
      prevWorkingRecord && prevWorkingRecord.act > 0
        ? ((currentRecord.act - prevWorkingRecord.act) / prevWorkingRecord.act) * 100
        : null;

    let headline = '';
    if (!currentRecord.hasActivity) {
      headline = t(
        `วันที่ ${currentRecord.day} (${currentRecord.weekday}) เป็นวันหยุดหรือไม่มีการเปิดเดินไลน์ผลิตในระบบ`,
        `Day ${currentRecord.day} (${currentRecord.weekday}) had no scheduled production or operating hours.`,
        `${currentRecord.day} 日 (${currentRecord.weekday}) 为停产/无排产日。`
      );
    } else if (currentRecord.status === 'unplanned') {
      headline = t(
        `วันที่ ${currentRecord.day} (${currentRecord.weekday}) ผลิตเสริมนอกแผนได้ ${currentRecord.act.toLocaleString()} ตัว ในเวลาทำงาน ${currentRecord.wt} ชม. (UPH ${currentRecord.uph}) ช่วยเติมยอดสะสมของเดือน`,
        `Day ${currentRecord.day} (${currentRecord.weekday}) delivered ${currentRecord.act.toLocaleString()} unplanned/OT units across ${currentRecord.wt} hrs (${currentRecord.uph} UPH), boosting monthly volume.`,
        `${currentRecord.day} 日 (${currentRecord.weekday}) 计划外/加班产出 ${currentRecord.act.toLocaleString()} 台，运行 ${currentRecord.wt} 小时 (UPH ${currentRecord.uph})。`
      );
    } else {
      const gapPhrase =
        currentRecord.gap >= 0
          ? t(`เกินแผน +${currentRecord.gap.toLocaleString()} ตัว`, `ahead by +${currentRecord.gap.toLocaleString()} pcs`, `超产 +${currentRecord.gap.toLocaleString()} 台`)
          : t(`ต่ำกว่าแผน ${currentRecord.gap.toLocaleString()} ตัว`, `short by ${currentRecord.gap.toLocaleString()} pcs`, `欠产 ${currentRecord.gap.toLocaleString()} 台`);
      const prevPhrase =
        vsPrevPct !== null
          ? t(
              `, ${vsPrevPct >= 0 ? 'เพิ่ม' : 'ลด'} ${Math.abs(vsPrevPct).toFixed(1)}% เทียบวันที่ ${prevWorkingRecord?.day}`,
              `, ${vsPrevPct >= 0 ? '+' : ''}${vsPrevPct.toFixed(1)}% vs Day ${prevWorkingRecord?.day}`,
              `，较 ${prevWorkingRecord?.day} 日 ${vsPrevPct >= 0 ? '+' : ''}${vsPrevPct.toFixed(1)}%`
            )
          : '';
      headline = t(
        `วันที่ ${currentRecord.day} (${currentRecord.weekday}) ผลิตได้ ${currentRecord.act.toLocaleString()} ตัว จากแผน ${currentRecord.plan.toLocaleString()} ตัว (${gapPhrase} · ${currentRecord.achievePct.toFixed(1)}%${prevPhrase})`,
        `Day ${currentRecord.day} (${currentRecord.weekday}) output reached ${currentRecord.act.toLocaleString()} vs ${currentRecord.plan.toLocaleString()} plan (${gapPhrase} · ${currentRecord.achievePct.toFixed(1)}%${prevPhrase}).`,
        `${currentRecord.day} 日 (${currentRecord.weekday}) 实际产出 ${currentRecord.act.toLocaleString()} 台 / 计划 ${currentRecord.plan.toLocaleString()} 台 (${gapPhrase} · ${currentRecord.achievePct.toFixed(1)}%${prevPhrase})。`
      );
    }

    const bullets: string[] = [];

    if (currentRecord.hasActivity) {
      // Bullet 1: Line A vs Line B Diagnosis
      if (scopeLine === 'all') {
        const lineANote = `Line A: ${currentRecord.aAct.toLocaleString()}/${currentRecord.aPlan.toLocaleString()} (${currentRecord.aGap >= 0 ? '+' : ''}${currentRecord.aGap.toLocaleString()}, UPH ${currentRecord.aUph})`;
        const lineBNote = `Line B: ${currentRecord.bAct.toLocaleString()}/${currentRecord.bPlan.toLocaleString()} (${currentRecord.bGap >= 0 ? '+' : ''}${currentRecord.bGap.toLocaleString()}, UPH ${currentRecord.bUph})`;
        const bottleneck =
          currentRecord.aGap < 0 && currentRecord.bGap >= 0
            ? t('Line B เกินแผนช่วยพยุงยอด ขณะที่ Line A ต่ำกว่าเป้า', 'Line B outperformed while Line A lagged plan', 'B线超产支撑总量，A线未达计划')
            : currentRecord.bGap < 0 && currentRecord.aGap >= 0
              ? t('Line A เป็นแรงขับหลัก ขณะที่ Line B ยังต่ำกว่าแผนเล็กน้อย', 'Line A drove total surplus while Line B trailed slightly', 'A线为主力超产引擎，B线略低于计划')
              : currentRecord.aGap >= 0 && currentRecord.bGap >= 0
                ? t('ทั้ง Line A และ Line B ทำยอดเกินแผนพร้อมกัน', 'Both Line A and Line B exceeded plan simultaneously', 'A线与B线双双超额完成计划')
                : t('ทั้ง 2 ไลน์ยังต่ำกว่าแผน ควรตรวจคอขวดและเวลาเดินเครื่อง', 'Both lines trailed plan; review bottlenecks and uptime', '双线均未达计划，建议排查瓶颈与停机');

        bullets.push(`${bottleneck} — ${lineANote} · ${lineBNote}`);
      } else {
        bullets.push(
          t(
            `เทียบค่าเฉลี่ยรายวันของเดือน: วันนี้${vsAvgPct >= 0 ? 'สูงกว่า' : 'ต่ำกว่า'}ค่าเฉลี่ย ${Math.abs(vsAvgPct).toFixed(1)}% (ค่าเฉลี่ยเดือน ${Math.round(monthStats.avgAct).toLocaleString()} ตัว/วัน)`,
            `vs Monthly Daily Avg: ${vsAvgPct >= 0 ? '+' : ''}${vsAvgPct.toFixed(1)}% (Month avg ${Math.round(monthStats.avgAct).toLocaleString()} pcs/day).`,
            `较本月日均水平 ${vsAvgPct >= 0 ? '+' : ''}${vsAvgPct.toFixed(1)}% (月日均 ${Math.round(monthStats.avgAct).toLocaleString()} 台)。`
          )
        );
      }

      // Bullet 2: UPH Speed & UPPH Labor Efficiency
      const uphDelta = currentRecord.uph - currentRecord.targetUphLine;
      const upphStr =
        currentRecord.upph !== null
          ? `${currentRecord.upph.toFixed(2)} vs ${currentRecord.targetUpph.toFixed(1)}`
          : '-';
      bullets.push(
        t(
          `ความเร็ว & ประสิทธิภาพคน: UPH รวม ${currentRecord.uph} ตัว/ชม. (${uphDelta >= 0 ? '+' : ''}${uphDelta} เทียบเกณฑ์ ${currentRecord.targetUphLine}) ใน ${currentRecord.wt} ชม. | กำลังคน ${currentRecord.attendance} คน · UPPH ${upphStr} ตัว/คน`,
          `Velocity & Labor: UPH ${currentRecord.uph} (${uphDelta >= 0 ? '+' : ''}${uphDelta} vs ${currentRecord.targetUphLine} target) over ${currentRecord.wt} hrs | ${currentRecord.attendance} staff · UPPH ${upphStr} pcs/person.`,
          `速度与人效：UPH ${currentRecord.uph} (目标 ${currentRecord.targetUphLine}) · 工时 ${currentRecord.wt}h | 出勤 ${currentRecord.attendance} 人 · UPPH ${upphStr} 台/人。`
        )
      );

      // Bullet 3: Idle Stop / Action Risk / Month Rhythm
      const idlePart = idleContext.matchedDaily
        ? t(
            `ข้อมูลหยุดไลน์วันนี้ (${idleContext.matchedDaily.date}): หยุด >1 นาที ${idleContext.matchedDaily.idleOver1MinTime} ชม. (${(idleContext.matchedDaily.idleOver1MinRate ?? 0).toFixed(1)}%) · >5 นาที ${idleContext.matchedDaily.idleOver5MinTime} ชม.`,
            `Daily Line Stop (${idleContext.matchedDaily.date}): >1m ${idleContext.matchedDaily.idleOver1MinTime}h (${(idleContext.matchedDaily.idleOver1MinRate ?? 0).toFixed(1)}%) · >5m ${idleContext.matchedDaily.idleOver5MinTime}h.`,
            `当日停机记录 (${idleContext.matchedDaily.date})：>1分钟 ${idleContext.matchedDaily.idleOver1MinTime}h (${(idleContext.matchedDaily.idleOver1MinRate ?? 0).toFixed(1)}%) · >5分钟 ${idleContext.matchedDaily.idleOver5MinTime}h。`
          )
        : idleContext.monthlyTrend
          ? t(
              `อ้างอิงเสถียรภาพประจำเดือน: อัตรา Line Stop >1 นาที ${idleContext.monthlyTrend.over1MinRate.toFixed(1)}% (>5 นาที ${idleContext.monthlyTrend.over5MinRate.toFixed(1)}%) | แผนแก้ไขเปิดอยู่ ${idleContext.openActions} รายการ`,
              `Monthly Reliability Benchmark: >1m Stop Rate ${idleContext.monthlyTrend.over1MinRate.toFixed(1)}% (>5m ${idleContext.monthlyTrend.over5MinRate.toFixed(1)}%) | ${idleContext.openActions} open countermeasures.`,
              `本月稳定性参考：>1分钟停机率 ${idleContext.monthlyTrend.over1MinRate.toFixed(1)}% (>5分钟 ${idleContext.monthlyTrend.over5MinRate.toFixed(1)}%) | 待跟进改善 ${idleContext.openActions} 项。`
            )
          : t(
              `จังหวะรายวันทั้งเดือน: เข้าเป้าแล้ว ${monthStats.passCount} จาก ${monthStats.workingDaysCount} วันทำงาน (Win Rate ${monthStats.winRatePct.toFixed(0)}%) | แผนแก้ไขคงค้าง ${idleContext.openActions} รายการ`,
              `Monthly Pace: ${monthStats.passCount}/${monthStats.workingDaysCount} working days on/above plan (${monthStats.winRatePct.toFixed(0)}% pass rate) | ${idleContext.openActions} open action items.`,
              `本月每日达标率：${monthStats.passCount}/${monthStats.workingDaysCount} 个工作日达标 (${monthStats.winRatePct.toFixed(0)}%) | 待跟进改善 ${idleContext.openActions} 项。`
            );
      bullets.push(idlePart);
    }

    return { statusMeta: meta, headline, bullets };
  }, [
    viewMode,
    monthStats,
    monthTargets,
    activePeriodLabel,
    currentRecord,
    prevWorkingRecord,
    scopeLine,
    idleContext,
    t,
  ]);

  // Step through days cleanly
  const handleStepDay = (dir: -1 | 1) => {
    const nextIdx = activeDayIndex + dir;
    if (nextIdx >= 0 && nextIdx < dailyRecords.length) {
      setViewMode('day');
      setSelectedDay(dailyRecords[nextIdx].day);
    }
  };

  // Copy executive summary text to clipboard
  const handleCopySummary = async () => {
    const titleLine = `[${plantName} · ${activePeriodLabel}] ${
      viewMode === 'day' && currentRecord
        ? `${t('วันที่', 'Day', '日期')} ${currentRecord.day} (${currentRecord.weekday})`
        : t('ภาพรวมทั้งเดือน', 'Full Month Summary', '全月每日汇总')
    }`;
    const body = [titleLine, narrativeLines.headline, ...narrativeLines.bullets.map(b => `- ${b}`)].join('\n');
    try {
      await navigator.clipboard.writeText(body);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Fallback ignored inside restricted iframes
    }
  };

  // Export Multi-Dimensional Daily Summary Workbook
  const handleExportSummaryExcel = () => {
    const rows = dailyRecords.map(r => ({
      Day: r.day,
      Weekday: r.weekday,
      Date: r.dateStr,
      'Line A Plan': r.aPlan,
      'Line A Act': r.aAct,
      'Line A Gap': r.aGap,
      'Line A Hrs': r.aWt,
      'Line A UPH': r.aUph,
      'Line A Staff': r.aAttendance,
      'Line A UPPH': r.aUpph ?? '',
      'Line B Plan': r.bPlan,
      'Line B Act': r.bAct,
      'Line B Gap': r.bGap,
      'Line B Hrs': r.bWt,
      'Line B UPH': r.bUph,
      'Line B Staff': r.bAttendance,
      'Line B UPPH': r.bUpph ?? '',
      'Scope Plan': r.plan,
      'Scope Act': r.act,
      'Scope Gap': r.gap,
      'Achieve %': Number(r.achievePct.toFixed(1)),
      'Scope Hrs': r.wt,
      'Scope UPH': r.uph,
      'Scope Staff': r.attendance,
      'Scope UPPH': r.upph ?? '',
      Status: getStatusMeta(r.status).shortLabel,
    }));

    const ws = XLSX.utils.json_to_sheet(rows);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daily Summary');
    XLSX.writeFile(wb, `Daily_Efficiency_Summary_${activePeriodKey}.xlsx`);
  };

  // Derived active display metrics depending on viewMode ('day' vs 'month')
  const focus = useMemo(() => {
    if (viewMode === 'month') {
      return {
        plan: monthStats.sumPlan,
        act: monthStats.sumAct,
        gap: monthStats.sumGap,
        achievePct: monthStats.achievePct,
        wt: monthStats.sumWt,
        uph: monthStats.avgUph,
        targetUphLine:
          scopeLine === 'lineA'
            ? monthTargets.aTgt
            : scopeLine === 'lineB'
              ? monthTargets.bTgt
              : monthTargets.combinedTgt,
        attendance: monthStats.avgAttendance,
        upph: monthStats.avgUpph,
        targetUpph:
          scopeLine === 'lineA'
            ? defaultsA.targetUpph
            : scopeLine === 'lineB'
              ? defaultsB.targetUpph
              : UPPH_DEFAULT_TARGETS.factory,
        aAct: monthStats.aSumAct,
        bAct: monthStats.bSumAct,
        aPlan: monthStats.aSumPlan,
        bPlan: monthStats.bSumPlan,
        aGap: monthStats.aSumGap,
        bGap: monthStats.bSumGap,
        aWt: monthStats.aSumWt,
        bWt: monthStats.bSumWt,
        aUph: monthStats.aAvgUph,
        bUph: monthStats.bAvgUph,
        aAtt: monthStats.aAvgAtt,
        bAtt: monthStats.bAvgAtt,
        aUpph: monthStats.aAvgUpph,
        bUpph: monthStats.bAvgUpph,
      };
    }

    const r = currentRecord;
    return {
      plan: r?.plan ?? 0,
      act: r?.act ?? 0,
      gap: r?.gap ?? 0,
      achievePct: r?.achievePct ?? 0,
      wt: r?.wt ?? 0,
      uph: r?.uph ?? 0,
      targetUphLine: r?.targetUphLine ?? monthTargets.combinedTgt,
      attendance: r?.attendance ?? 0,
      upph: r?.upph ?? null,
      targetUpph: r?.targetUpph ?? UPPH_DEFAULT_TARGETS.factory,
      aAct: r?.aAct ?? 0,
      bAct: r?.bAct ?? 0,
      aPlan: r?.aPlan ?? 0,
      bPlan: r?.bPlan ?? 0,
      aGap: r?.aGap ?? 0,
      bGap: r?.bGap ?? 0,
      aWt: r?.aWt ?? 0,
      bWt: r?.bWt ?? 0,
      aUph: r?.aUph ?? 0,
      bUph: r?.bUph ?? 0,
      aAtt: r?.aAttendance ?? 0,
      bAtt: r?.bAttendance ?? 0,
      aUpph: r?.aUpph ?? null,
      bUpph: r?.bUpph ?? null,
    };
  }, [viewMode, monthStats, currentRecord, scopeLine, monthTargets, defaultsA, defaultsB]);

  const totalBothAct = focus.aAct + focus.bAct;
  const aContribPct = totalBothAct > 0 ? (focus.aAct / totalBothAct) * 100 : 0;
  const bContribPct = totalBothAct > 0 ? (focus.bAct / totalBothAct) * 100 : 0;

  const dodDelta = useMemo(() => {
    if (viewMode !== 'day' || !currentRecord || !prevWorkingRecord || prevWorkingRecord.act <= 0) {
      return null;
    }
    const diff = currentRecord.act - prevWorkingRecord.act;
    const pct = (diff / prevWorkingRecord.act) * 100;
    return { prevDay: prevWorkingRecord.day, diff, pct };
  }, [viewMode, currentRecord, prevWorkingRecord]);

  const StatusIcon = narrativeLines.statusMeta.Icon;

  return (
    <section
      aria-label={t(
        'สรุปประสิทธิภาพรายวันครบทุกมิติ',
        'Multi-Dimensional Daily Efficiency Summary',
        '每日生产与效率多维总结'
      )}
      className="bg-white border border-slate-200 rounded-md mb-5 overflow-hidden shadow-xs"
    >
      {/* 1. Header Control Bar */}
      <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/70 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start sm:items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded bg-[#0070c0] text-white flex items-center justify-center shrink-0">
            <Activity className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-bold text-slate-900 tracking-tight">
                {t(
                  'สรุปประสิทธิภาพรายวัน (Daily Overview & Multi-Dimensional Diagnosis)',
                  'Daily Efficiency Summary (Multi-Dimensional Diagnosis)',
                  '每日生产效率总览（多维度诊断总结）'
                )}
              </h2>
            </div>
            <p className="text-xs text-slate-500 mt-0.5 truncate">
              {plantName} · {activePeriodLabel} ·{' '}
              {scopeLine === 'all'
                ? t('รวม Line A + Line B', 'Combined Line A + Line B', 'Line A + Line B 汇总')
                : scopeLine === 'lineA'
                  ? 'Line A'
                  : 'Line B'}
              {viewMode === 'day' && currentRecord
                ? ` · ${t('วันที่', 'Day', '日期')} ${currentRecord.day} (${currentRecord.weekday})`
                : ` · ${t('ภาพรวมทุกวันในเดือน', 'Full Month Daily View', '全月每日汇总')}`}
            </p>
          </div>
        </div>

        {/* Interactive Controls (Single-line controls, whitespace-nowrap) */}
        <div className="flex flex-wrap items-center gap-2">
          {/* View Mode Switcher */}
          <div className="inline-flex border border-slate-200 rounded overflow-hidden bg-white">
            <button
              type="button"
              onClick={() => setViewMode('day')}
              className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                viewMode === 'day'
                  ? 'bg-[#0070c0] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t('เจาะรายวัน', 'Single Day', '单日诊断')}
            </button>
            <button
              type="button"
              onClick={() => setViewMode('month')}
              className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 border-l border-slate-200 transition-colors ${
                viewMode === 'month'
                  ? 'bg-[#0070c0] text-white'
                  : 'text-slate-600 hover:bg-slate-50'
              }`}
            >
              {t('ภาพรวมทั้งเดือน', 'Month Rhythm', '全月节奏')}
            </button>
          </div>

          {/* Day Navigator */}
          <div className="inline-flex items-center border border-slate-200 rounded bg-white">
            <button
              type="button"
              onClick={() => handleStepDay(-1)}
              disabled={activeDayIndex <= 0}
              title={t('วันก่อนหน้า', 'Previous Day', '前一天')}
              className="px-2 py-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35 whitespace-nowrap shrink-0"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <select
              aria-label={t('เลือกวันที่', 'Select day', '选择日期')}
              value={selectedDay}
              onChange={(e) => {
                setViewMode('day');
                setSelectedDay(Number(e.target.value));
              }}
              className="text-xs font-semibold text-slate-800 bg-transparent px-1.5 py-1.5 border-x border-slate-200 focus:outline-none tabular-nums"
            >
              {dailyRecords.map(r => (
                <option key={r.day} value={r.day}>
                  {`${r.day} ${r.weekday}${r.act > 0 ? ` · ${r.act.toLocaleString()}` : ''}`}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => handleStepDay(1)}
              disabled={activeDayIndex >= dailyRecords.length - 1}
              title={t('วันถัดไป', 'Next Day', '后一天')}
              className="px-2 py-1.5 text-slate-600 hover:bg-slate-50 disabled:opacity-35 whitespace-nowrap shrink-0"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Line Scope Switcher */}
          <div className="inline-flex border border-slate-200 rounded overflow-hidden bg-white">
            {(['all', 'lineA', 'lineB'] as const).map((key, idx) => (
              <button
                key={key}
                type="button"
                onClick={() => setScopeLine(key)}
                className={`px-2.5 py-1.5 text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                  idx > 0 ? 'border-l border-slate-200' : ''
                } ${
                  scopeLine === key
                    ? 'bg-slate-800 text-white'
                    : 'text-slate-600 hover:bg-slate-50'
                }`}
              >
                {key === 'all' ? t('รวม 2 ไลน์', 'All', '汇总') : key === 'lineA' ? 'Line A' : 'Line B'}
              </button>
            ))}
          </div>

          {/* Copy Narrative Button */}
          <button
            type="button"
            onClick={handleCopySummary}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {copied ? (
              <Check className="w-3.5 h-3.5 text-emerald-600" />
            ) : (
              <Copy className="w-3.5 h-3.5 text-slate-500" />
            )}
            <span>
              {copied
                ? t('คัดลอกแล้ว', 'Copied', '已复制')
                : t('คัดลอกสรุป', 'Copy Summary', '复制总结')}
            </span>
          </button>

          {/* Export Excel */}
          <button
            type="button"
            onClick={handleExportSummaryExcel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5 text-slate-500" />
            <span>Excel</span>
          </button>

          {/* Collapse/Expand Toggle */}
          <button
            type="button"
            onClick={() => setIsExpanded(!isExpanded)}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-50 whitespace-nowrap shrink-0"
          >
            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
            <span>{isExpanded ? t('ย่อ', 'Collapse', '收起') : t('ขยาย', 'Expand', '展开')}</span>
          </button>
        </div>
      </div>

      {isExpanded && (
        <>
          {/* 2. Executive Daily Verdict & Automated Diagnostic Narrative */}
          <div className={`px-4 py-3 border-b border-slate-200 ${narrativeLines.statusMeta.surfaceCls}`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <div className={`inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide ${narrativeLines.statusMeta.textCls}`}>
                <StatusIcon className="w-4 h-4 shrink-0" />
                <span>{narrativeLines.statusMeta.label}</span>
              </div>

              {/* Quick day jump shortcuts */}
              <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                <button
                  type="button"
                  onClick={() => {
                    setViewMode('day');
                    setSelectedDay(latestActiveDay);
                  }}
                  className="hover:text-[#0070c0] font-medium underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  {t(`ล่าสุด (วันที่ ${latestActiveDay})`, `Latest (Day ${latestActiveDay})`, `最新 (${latestActiveDay}日)`)}
                </button>
                {monthStats.peakActDay && (
                  <>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('day');
                        setSelectedDay(monthStats.peakActDay!.day);
                      }}
                      className="hover:text-emerald-700 font-medium underline underline-offset-2 whitespace-nowrap shrink-0 tabular-nums"
                    >
                      {t(
                        `สูงสุด: วันที่ ${monthStats.peakActDay.day} (${monthStats.peakActDay.act.toLocaleString()})`,
                        `Peak: Day ${monthStats.peakActDay.day} (${monthStats.peakActDay.act.toLocaleString()})`,
                        `最高: ${monthStats.peakActDay.day}日 (${monthStats.peakActDay.act.toLocaleString()})`
                      )}
                    </button>
                  </>
                )}
                {monthStats.lowestActDay && (
                  <>
                    <span className="text-slate-300">·</span>
                    <button
                      type="button"
                      onClick={() => {
                        setViewMode('day');
                        setSelectedDay(monthStats.lowestActDay!.day);
                      }}
                      className="hover:text-rose-700 font-medium underline underline-offset-2 whitespace-nowrap shrink-0 tabular-nums"
                    >
                      {t(
                        `ต่ำสุด: วันที่ ${monthStats.lowestActDay.day} (${monthStats.lowestActDay.act.toLocaleString()})`,
                        `Low: Day ${monthStats.lowestActDay.day} (${monthStats.lowestActDay.act.toLocaleString()})`,
                        `最低: ${monthStats.lowestActDay.day}日 (${monthStats.lowestActDay.act.toLocaleString()})`
                      )}
                    </button>
                  </>
                )}
              </div>
            </div>

            <p className="text-sm font-semibold text-slate-900 leading-snug">
              {narrativeLines.headline}
            </p>

            {narrativeLines.bullets.length > 0 && (
              <ul className="mt-2 space-y-1 text-xs text-slate-700">
                {narrativeLines.bullets.map((line, i) => (
                  <li key={i} className="flex items-start gap-2">
                    <span className="text-slate-400 font-bold select-none">›</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* 3. Six-Dimension Hairline-Divided Scorecard Grid (Single Surface, Zero Nested Cards) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-slate-200 border-b border-slate-200">
            {/* Dim 1: Volume & Plan Attainment */}
            <div className="p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>{t('1. ผลผลิตเทียบแผน', '1. Output vs Plan', '1. 产出与计划')}</span>
                <span className="tabular-nums text-slate-700">{focus.achievePct.toFixed(1)}%</span>
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {focus.act.toLocaleString()}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  / {focus.plan.toLocaleString()}
                </span>
              </div>
              <div className="mt-1 flex items-center gap-1.5 text-xs tabular-nums">
                {focus.gap >= 0 ? (
                  <TrendingUp className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <TrendingDown className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                )}
                <span className={focus.gap >= 0 ? 'text-emerald-700 font-semibold' : 'text-rose-700 font-semibold'}>
                  {focus.gap >= 0 ? `+${focus.gap.toLocaleString()}` : focus.gap.toLocaleString()} {t('ตัว', 'pcs', '台')}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                {dodDelta
                  ? t(
                      `เทียบวันที่ ${dodDelta.prevDay}: ${dodDelta.pct >= 0 ? '+' : ''}${dodDelta.pct.toFixed(1)}% (${dodDelta.diff >= 0 ? '+' : ''}${dodDelta.diff.toLocaleString()})`,
                      `vs Day ${dodDelta.prevDay}: ${dodDelta.pct >= 0 ? '+' : ''}${dodDelta.pct.toFixed(1)}%`,
                      `较${dodDelta.prevDay}日: ${dodDelta.pct >= 0 ? '+' : ''}${dodDelta.pct.toFixed(1)}%`
                    )
                  : t(
                      `สัดส่วน A ${aContribPct.toFixed(0)}% / B ${bContribPct.toFixed(0)}%`,
                      `Mix: A ${aContribPct.toFixed(0)}% / B ${bContribPct.toFixed(0)}%`,
                      `占比: A ${aContribPct.toFixed(0)}% / B ${bContribPct.toFixed(0)}%`
                    )}
              </div>
            </div>

            {/* Dim 2: Hourly Productivity (UPH) */}
            <div className="p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>{t('2. ความเร็วผลิต (UPH)', '2. Hourly Rate (UPH)', '2. 小时产能 (UPH)')}</span>
                <Zap className="w-3.5 h-3.5 text-[#0070c0]" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {focus.uph}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  {t('ตัว/ชม.', 'pcs/hr', '台/时')}
                </span>
              </div>
              <div className="mt-1 text-xs tabular-nums">
                <span
                  className={
                    focus.uph >= focus.targetUphLine
                      ? 'text-emerald-700 font-semibold'
                      : 'text-amber-700 font-semibold'
                  }
                >
                  {focus.uph - focus.targetUphLine >= 0
                    ? `+${focus.uph - focus.targetUphLine}`
                    : focus.uph - focus.targetUphLine}{' '}
                  {t(`เทียบเป้า ${focus.targetUphLine}`, `vs ${focus.targetUphLine} tgt`, `较目标 ${focus.targetUphLine}`)}
                </span>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                Line A: {focus.aUph} (Tgt {monthTargets.aTgt}) · B: {focus.bUph} (Tgt {monthTargets.bTgt})
              </div>
            </div>

            {/* Dim 3: Labor Efficiency (UPPH & Manpower) */}
            <div className="p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>{t('3. ประสิทธิภาพคน (UPPH)', '3. Labor (UPPH)', '3. 人效 (UPPH)')}</span>
                <Users className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {focus.upph !== null ? focus.upph.toFixed(2) : '-'}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  / {focus.targetUpph.toFixed(1)}
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-700 tabular-nums font-medium">
                {t('กำลังคน', 'Staff', '出勤')}: {focus.attendance.toLocaleString()} {t('คน', 'ppl', '人')}
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                Line A: {focus.aUpph !== null ? focus.aUpph.toFixed(2) : '-'} · Line B:{' '}
                {focus.bUpph !== null ? focus.bUpph.toFixed(2) : '-'}
              </div>
            </div>

            {/* Dim 4: Line Utilization & Hours */}
            <div className="p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>{t('4. เวลาเดินเครื่อง', '4. Operating Hours', '4. 线体工时')}</span>
                <Clock className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {focus.wt.toLocaleString()}
                </span>
                <span className="text-xs text-slate-500">{t('ชม. รวม', 'hrs', '小时')}</span>
              </div>
              <div className="mt-1 text-xs text-slate-700 tabular-nums font-medium">
                Line A {focus.aWt}h · Line B {focus.bWt}h
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                {t(
                  `ค่าเฉลี่ยเดือน: ${monthStats.avgWt.toFixed(1)} ชม./วัน`,
                  `Month avg: ${monthStats.avgWt.toFixed(1)} hrs/day`,
                  `月均: ${monthStats.avgWt.toFixed(1)} 时/天`
                )}
              </div>
            </div>

            {/* Dim 5: Line Stop & Action Stability */}
            <div className="p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>{t('5. เสถียรภาพ & หยุดไลน์', '5. Stability & Stops', '5. 稳定性与停机')}</span>
                {onNavigateToSheet && (
                  <button
                    type="button"
                    onClick={() => onNavigateToSheet('line-idle')}
                    className="text-[#0070c0] hover:underline font-medium inline-flex items-center gap-0.5 whitespace-nowrap shrink-0"
                  >
                    <span>{t('ดูเพิ่ม', 'Detail', '详情')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
              {idleContext.matchedDaily ? (
                <>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-slate-900 tabular-nums">
                      {(idleContext.matchedDaily.idleOver1MinRate ?? 0).toFixed(1)}%
                    </span>
                    <span className="text-xs text-slate-500">{t('หยุด >1น.', '>1m stop', '>1分停机')}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-700 tabular-nums">
                    {idleContext.matchedDaily.idleOver1MinTime}h · &gt;5m:{' '}
                    {idleContext.matchedDaily.idleOver5MinTime}h
                  </div>
                </>
              ) : idleContext.monthlyTrend ? (
                <>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-slate-900 tabular-nums">
                      {idleContext.monthlyTrend.over1MinRate.toFixed(1)}%
                    </span>
                    <span className="text-xs text-slate-500">{t('เฉลี่ยเดือน', 'mo. >1m', '月停机率')}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-700 tabular-nums">
                    &gt;5m: {idleContext.monthlyTrend.over5MinRate.toFixed(1)}% (Tgt {idleContext.targets.over5MinTgt}%)
                  </div>
                </>
              ) : (
                <>
                  <div className="mt-1.5 flex items-baseline gap-2">
                    <span className="text-xl font-bold text-slate-900 tabular-nums">
                      {idleContext.targets.over1MinTgt}%
                    </span>
                    <span className="text-xs text-slate-500">{t('เกณฑ์คุม', 'Stop Tgt', '停机目标')}</span>
                  </div>
                  <div className="mt-1 text-xs text-slate-600">
                    {t('ไม่มีบันทึกหยุดรายวัน', 'No daily idle log', '暂无当日停机记录')}
                  </div>
                </>
              )}
              <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                {t(
                  `Action คงค้าง: ${idleContext.openActions} รายการ`,
                  `Open Actions: ${idleContext.openActions}`,
                  `待处理改善: ${idleContext.openActions} 项`
                )}
              </div>
            </div>

            {/* Dim 6: Monthly Daily Rhythm & Win Rate */}
            <div className="p-3.5">
              <div className="text-[11px] font-semibold uppercase tracking-wider text-slate-500 flex items-center justify-between">
                <span>{t('6. วินัยรายวันทั้งเดือน', '6. Monthly Rhythm', '6. 全月日清达成')}</span>
                <Calendar className="w-3.5 h-3.5 text-slate-500" />
              </div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-xl font-bold text-slate-900 tabular-nums">
                  {monthStats.passCount}/{monthStats.workingDaysCount}
                </span>
                <span className="text-xs text-slate-500 tabular-nums">
                  ({monthStats.winRatePct.toFixed(0)}%)
                </span>
              </div>
              <div className="mt-1 text-xs text-slate-700 tabular-nums">
                <span className="text-emerald-700 font-medium">✓ {monthStats.passCount}</span>
                {' · '}
                <span className="text-amber-700 font-medium">▲ {monthStats.watchCount}</span>
                {' · '}
                <span className="text-rose-700 font-medium">✕ {monthStats.behindCount}</span>
              </div>
              <div className="mt-1.5 text-[11px] text-slate-500 tabular-nums">
                {monthStats.peakUphDay
                  ? t(
                      `UPH สูงสุด: วันที่ ${monthStats.peakUphDay.day} (${monthStats.peakUphDay.uph})`,
                      `Peak UPH: Day ${monthStats.peakUphDay.day} (${monthStats.peakUphDay.uph})`,
                      `峰值UPH: ${monthStats.peakUphDay.day}日 (${monthStats.peakUphDay.uph})`
                    )
                  : '-'}
              </div>
            </div>
          </div>

          {/* 4. Line-by-Line Comparison Table for Selected Day / Month */}
          <div className="overflow-x-auto border-b border-slate-200">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                  <th className="py-2 px-3 font-semibold">{t('ไลน์ผลิต', 'Production Line', '产线')}</th>
                  <th className="py-2 px-3 font-semibold text-right">Plan</th>
                  <th className="py-2 px-3 font-semibold text-right">Act</th>
                  <th className="py-2 px-3 font-semibold text-right">Gap</th>
                  <th className="py-2 px-3 font-semibold text-right">{t('% สำเร็จ', 'Achieve %', '达成率')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{t('ชั่วโมง', 'Hrs', '工时')}</th>
                  <th className="py-2 px-3 font-semibold text-right">UPH / {t('เป้า', 'Tgt', '目标')}</th>
                  <th className="py-2 px-3 font-semibold text-right">{t('กำลังคน', 'Staff', '人数')}</th>
                  <th className="py-2 px-3 font-semibold text-right">UPPH / {t('เป้า', 'Tgt', '目标')}</th>
                  <th className="py-2 px-3 font-semibold">{t('การประเมินผล', 'Diagnosis', '评估状态')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 tabular-nums">
                {[
                  {
                    key: 'lineA',
                    name: lineA?.prodLine || 'Line A',
                    plan: focus.aPlan,
                    act: focus.aAct,
                    gap: focus.aGap,
                    wt: focus.aWt,
                    uph: focus.aUph,
                    tgtUph: monthTargets.aTgt,
                    att: focus.aAtt,
                    upph: focus.aUpph,
                    tgtUpph: defaultsA.targetUpph,
                  },
                  {
                    key: 'lineB',
                    name: lineB?.prodLine || 'Line B',
                    plan: focus.bPlan,
                    act: focus.bAct,
                    gap: focus.bGap,
                    wt: focus.bWt,
                    uph: focus.bUph,
                    tgtUph: monthTargets.bTgt,
                    att: focus.bAtt,
                    upph: focus.bUpph,
                    tgtUpph: defaultsB.targetUpph,
                  },
                ].map(row => {
                  const pct = row.plan > 0 ? (row.act / row.plan) * 100 : row.act > 0 ? 100 : 0;
                  const statusLabel =
                    row.plan === 0 && row.act === 0
                      ? t('หยุดผลิต', 'Off', '休')
                      : row.plan === 0 && row.act > 0
                        ? t('ผลิตนอกแผน', 'Extra OT', '加班')
                        : pct >= 100
                          ? t('เข้าเป้า / เกินแผน', 'On / Above Plan', '达标/超产')
                          : pct >= 90
                            ? t('ใกล้เป้า', 'Near Target', '接近目标')
                            : t('ต่ำกว่าแผน', 'Behind Plan', '低于计划');
                  const statusCls =
                    row.plan === 0 && row.act === 0
                      ? 'text-slate-400'
                      : row.plan === 0 && row.act > 0
                        ? 'text-sky-700 font-medium'
                        : pct >= 100
                          ? 'text-emerald-700 font-semibold'
                          : pct >= 90
                            ? 'text-amber-700 font-medium'
                            : 'text-rose-700 font-semibold';

                  return (
                    <tr key={row.key} className="hover:bg-slate-50/70">
                      <td className="py-2 px-3 font-semibold text-slate-900">{row.name}</td>
                      <td className="py-2 px-3 text-right text-slate-700">{row.plan.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right font-semibold text-slate-900">{row.act.toLocaleString()}</td>
                      <td
                        className={`py-2 px-3 text-right font-semibold ${
                          row.gap >= 0 ? 'text-emerald-700' : 'text-rose-700'
                        }`}
                      >
                        {row.gap > 0 ? `+${row.gap.toLocaleString()}` : row.gap.toLocaleString()}
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700">{pct.toFixed(1)}%</td>
                      <td className="py-2 px-3 text-right text-slate-700">{row.wt.toLocaleString()}</td>
                      <td className="py-2 px-3 text-right">
                        <span className={row.uph >= row.tgtUph ? 'font-semibold text-emerald-700' : 'text-slate-800 font-semibold'}>
                          {row.uph}
                        </span>
                        <span className="text-slate-400"> / {row.tgtUph}</span>
                      </td>
                      <td className="py-2 px-3 text-right text-slate-700">{row.att > 0 ? row.att : '-'}</td>
                      <td className="py-2 px-3 text-right">
                        <span className="font-semibold text-slate-900">
                          {row.upph !== null ? row.upph.toFixed(2) : '-'}
                        </span>
                        <span className="text-slate-400"> / {row.tgtUpph.toFixed(1)}</span>
                      </td>
                      <td className={`py-2 px-3 ${statusCls}`}>{statusLabel}</td>
                    </tr>
                  );
                })}

                {/* Combined Total Row */}
                <tr className="bg-slate-50/90 font-semibold border-t border-slate-200">
                  <td className="py-2 px-3 text-slate-900">
                    {viewMode === 'day'
                      ? t('รวมทั้งโรงงาน (วันนี้)', 'Factory Total (Day)', '全厂当日合计')
                      : t('รวมทั้งโรงงาน (ทั้งเดือน)', 'Factory Total (Month)', '全厂全月合计')}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-800">
                    {(focus.aPlan + focus.bPlan).toLocaleString()}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-950">
                    {(focus.aAct + focus.bAct).toLocaleString()}
                  </td>
                  <td
                    className={`py-2 px-3 text-right ${
                      focus.aGap + focus.bGap >= 0 ? 'text-emerald-700' : 'text-rose-700'
                    }`}
                  >
                    {focus.aGap + focus.bGap > 0
                      ? `+${(focus.aGap + focus.bGap).toLocaleString()}`
                      : (focus.aGap + focus.bGap).toLocaleString()}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-900">
                    {focus.aPlan + focus.bPlan > 0
                      ? (((focus.aAct + focus.bAct) / (focus.aPlan + focus.bPlan)) * 100).toFixed(1)
                      : focus.aAct + focus.bAct > 0
                        ? '100.0'
                        : '0.0'}
                    %
                  </td>
                  <td className="py-2 px-3 text-right text-slate-800">
                    {(focus.aWt + focus.bWt).toLocaleString()}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-900">
                    {focus.aWt + focus.bWt > 0
                      ? Math.round((focus.aAct + focus.bAct) / (focus.aWt + focus.bWt))
                      : 0}
                    <span className="text-slate-400 font-normal"> / {monthTargets.combinedTgt}</span>
                  </td>
                  <td className="py-2 px-3 text-right text-slate-800">
                    {focus.aAtt + focus.bAtt > 0 ? focus.aAtt + focus.bAtt : '-'}
                  </td>
                  <td className="py-2 px-3 text-right text-slate-900">
                    {focus.aAtt + focus.bAtt > 0 && focus.aAct + focus.bAct > 0
                      ? ((focus.aAct + focus.bAct) / (focus.aAtt + focus.bAtt)).toFixed(2)
                      : '-'}
                    <span className="text-slate-400 font-normal"> / {UPPH_DEFAULT_TARGETS.factory.toFixed(1)}</span>
                  </td>
                  <td className={`py-2 px-3 ${narrativeLines.statusMeta.textCls}`}>
                    {narrativeLines.statusMeta.shortLabel}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* 5. Interactive Daily Health Strip Across All Days of the Month */}
          <div className="px-4 py-3 bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div className="text-xs font-semibold text-slate-700">
                {t(
                  'แถบติดตามสถานะรายวันทั้งเดือน (คลิกวันที่เพื่อดูบทวิเคราะห์รายวัน)',
                  'Monthly Daily Health Strip (click any day to inspect full diagnosis)',
                  '全月每日达成状态条（点击任意日期查看当日多维诊断）'
                )}
              </div>
              <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600">
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-emerald-500 inline-block rounded-xs" />
                  <span>{t('เข้าเป้า ≥100%', 'On Plan ≥100%', '达标 ≥100%')}</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-amber-500 inline-block rounded-xs" />
                  <span>90–99.9%</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-rose-600 inline-block rounded-xs" />
                  <span>&lt;90%</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="w-2.5 h-2.5 bg-sky-500 inline-block rounded-xs" />
                  <span>{t('OT นอกแผน', 'Extra OT', '加班')}</span>
                </span>
                {onNavigateToSheet && (
                  <button
                    type="button"
                    onClick={() => onNavigateToSheet('daily-trend')}
                    className="text-[#0070c0] hover:underline font-medium inline-flex items-center gap-1 whitespace-nowrap shrink-0"
                  >
                    <span>{t('เปิดกราฟ Daily Trend', 'Open Daily Trend', '打开每日趋势图')}</span>
                    <ArrowRight className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-[repeat(auto-fill,minmax(42px,1fr))] gap-1">
              {dailyRecords.map(r => {
                const isSelected = viewMode === 'day' && r.day === selectedDay;
                const sMeta = getStatusMeta(r.status);
                const heightPct = r.hasActivity
                  ? Math.min(100, Math.max(18, Math.round(r.achievePct * 0.72)))
                  : 12;

                return (
                  <button
                    key={r.day}
                    type="button"
                    onClick={() => {
                      setViewMode('day');
                      setSelectedDay(r.day);
                    }}
                    title={`${r.day} ${r.weekday} · Act ${r.act.toLocaleString()} / Plan ${r.plan.toLocaleString()} (${r.achievePct.toFixed(1)}%) · UPH ${r.uph}`}
                    className={`flex flex-col items-center p-1 rounded border text-center transition-colors ${
                      isSelected
                        ? 'border-[#0070c0] bg-sky-50/70 ring-1 ring-[#0070c0]'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <span
                      className={`text-[10px] font-bold tabular-nums leading-none ${
                        isSelected ? 'text-[#0070c0]' : 'text-slate-700'
                      }`}
                    >
                      {r.day}
                    </span>
                    <span className="text-[9px] text-slate-400 leading-tight mb-1">
                      {r.weekday.slice(0, 2)}
                    </span>
                    <div className="w-full h-7 bg-slate-100 rounded-xs flex items-end justify-center overflow-hidden p-0.5">
                      <div
                        className={`w-full rounded-xs ${sMeta.barCls}`}
                        style={{ height: `${heightPct}%` }}
                      />
                    </div>
                    <span className="text-[9px] font-medium text-slate-600 tabular-nums mt-0.5 leading-none">
                      {r.hasActivity ? (r.uph > 0 ? r.uph : '-') : '·'}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </section>
  );
};
