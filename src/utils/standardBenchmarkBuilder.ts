import {
  MonthlyEfficiencyRow,
  PeriodStorageState,
  StandardCapacityBenchmarkData,
  StandardCapacityDayRecord,
  UpphSheetData,
} from '../types/oec';
import { getLineDefaultsForMonth } from './upphCalculator';

export const ALL_2026_PERIOD_KEYS = [
  '2026-01',
  '2026-02',
  '2026-03',
  '2026-04',
  '2026-05',
  '2026-06',
  '2026-07',
  '2026-08',
  '2026-09',
  '2026-10',
  '2026-11',
  '2026-12',
] as const;

/**
 * Build a live linked StandardCapacityBenchmarkData object for any month ('2026-01'..'2026-12')
 * directly from periodData (Daily OEC), monthlyEfficiency (targets), and upphSheet (staffing),
 * while preserving explicit stored benchmark overrides (such as the December 2026 STD sheet or user edits).
 */
export function buildLinkedStandardBenchmarkForPeriod(
  periodKey: string,
  periodData: PeriodStorageState,
  monthlyEfficiency: MonthlyEfficiencyRow[],
  upphSheet: UpphSheetData,
  overrides: Record<string, StandardCapacityBenchmarkData> = {},
  decemberBaseline?: StandardCapacityBenchmarkData
): StandardCapacityBenchmarkData {
  // 1. Return explicit user override if saved for this period
  if (overrides[periodKey] && overrides[periodKey].days?.length > 0) {
    return overrides[periodKey];
  }

  // 2. Preserve December 2026 exact uploaded Standard Capacity & Manpower benchmark baseline
  if (periodKey === '2026-12' && decemberBaseline && decemberBaseline.days?.length > 0) {
    return decemberBaseline;
  }

  const periodEntry = periodData[periodKey];
  const effRow = monthlyEfficiency.find(m => m.month === periodKey);
  const aUphTarget = effRow?.lineATargetUph && effRow.lineATargetUph > 0 ? effRow.lineATargetUph : 110;
  const bUphTarget = effRow?.lineBTargetUph && effRow.lineBTargetUph > 0 ? effRow.lineBTargetUph : 100;

  const defaultsA = getLineDefaultsForMonth(periodKey, 'Line A');
  const defaultsB = getLineDefaultsForMonth(periodKey, 'Line B');

  const upphMatrix = upphSheet.periodMatrices?.[periodKey];
  const upphLines =
    upphMatrix?.lines?.length
      ? upphMatrix.lines
      : upphSheet.activeMonth === periodKey
        ? upphSheet.lines
        : [];
  const upphA = upphLines.find(l => l.prodLine.toLowerCase().includes('a'));
  const upphB = upphLines.find(l => l.prodLine.toLowerCase().includes('b'));

  if (!periodEntry || !periodEntry.days?.length || !periodEntry.lines?.length) {
    return {
      plant: 'HTC Ref(泰国冰箱)',
      period: periodKey,
      days: [],
    };
  }

  const lineA =
    periodEntry.lines.find(l => l.prodLine.toLowerCase().includes('a')) || periodEntry.lines[0];
  const lineB =
    periodEntry.lines.find(l => l.prodLine.toLowerCase().includes('b')) ||
    (periodEntry.lines.length > 1 ? periodEntry.lines[1] : undefined);

  const sortedDays = [...periodEntry.days].sort((a, b) => a.day - b.day);

  const records: StandardCapacityDayRecord[] = [];

  sortedDays.forEach(d => {
    const aPlan = Number(lineA?.planning[d.day] ?? 0);
    const aAct = Number(lineA?.act[d.day] ?? 0);
    const aWt = Number(lineA?.workTime[d.day] ?? 0);

    const bPlan = Number(lineB?.planning[d.day] ?? 0);
    const bAct = Number(lineB?.act[d.day] ?? 0);
    const bWt = Number(lineB?.workTime[d.day] ?? 0);

    const hasActivity = aPlan > 0 || aAct > 0 || aWt > 0 || bPlan > 0 || bAct > 0 || bWt > 0;
    if (!hasActivity) return;

    const aHasActivity = aPlan > 0 || aAct > 0 || aWt > 0;
    const bHasActivity = bPlan > 0 || bAct > 0 || bWt > 0;

    const aUphAct = aWt > 0 ? Math.round(aAct / aWt) : 0;
    const bUphAct = bWt > 0 ? Math.round(bAct / bWt) : 0;

    const aMpStd = aHasActivity ? Number(upphA?.onTheJob?.[d.day] ?? 0) || defaultsA.onTheJob : 0;
    const aMpAct =
      aAct > 0 || aWt > 0
        ? Number(upphA?.attendance?.[d.day] ?? 0) || defaultsA.attendance
        : 0;

    const bMpStd = bHasActivity ? Number(upphB?.onTheJob?.[d.day] ?? 0) || defaultsB.onTheJob : 0;
    const bMpAct =
      bAct > 0 || bWt > 0
        ? Number(upphB?.attendance?.[d.day] ?? 0) || defaultsB.attendance
        : 0;

    // Target Output follows recorded daily Plan, or falls back to UPH Target * WorkTime if unplanned OT run
    const aTargetOut = aPlan > 0 ? aPlan : aWt > 0 ? Math.round(aUphTarget * aWt) : 0;
    const bTargetOut = bPlan > 0 ? bPlan : bWt > 0 ? Math.round(bUphTarget * bWt) : 0;

    records.push({
      day: d.day,
      weekday: d.weekday,
      lineA: {
        manpowerStd: aMpStd,
        manpowerAct: aMpAct,
        outputTarget: aTargetOut,
        outputAct: aAct,
        workTime: aWt,
        uphTarget: aUphTarget,
        uphAct: aUphAct,
        uphDiff: aAct > 0 || aWt > 0 ? aUphAct - aUphTarget : 0,
      },
      lineB: {
        manpowerStd: bMpStd,
        manpowerAct: bMpAct,
        outputTarget: bTargetOut,
        outputAct: bAct,
        workTime: bWt,
        uphTarget: bUphTarget,
        uphAct: bUphAct,
        uphDiff: bAct > 0 || bWt > 0 ? bUphAct - bUphTarget : 0,
      },
    });
  });

  return {
    plant: lineA?.plant || 'HTC Ref(泰国冰箱)',
    period: periodKey,
    days: records,
    updatedAt: periodEntry.updatedAt,
  };
}

/**
 * Build a complete 12-month map ('2026-01'..'2026-12') of linked StandardCapacityBenchmarkData
 */
export function buildAllMonthsStandardBenchmarks(
  periodData: PeriodStorageState,
  monthlyEfficiency: MonthlyEfficiencyRow[],
  upphSheet: UpphSheetData,
  overrides: Record<string, StandardCapacityBenchmarkData> = {},
  decemberBaseline?: StandardCapacityBenchmarkData,
  year = 2026
): Record<string, StandardCapacityBenchmarkData> {
  const result: Record<string, StandardCapacityBenchmarkData> = {};
  for (let m = 1; m <= 12; m++) {
    const key = `${year}-${String(m).padStart(2, '0')}`;
    result[key] = buildLinkedStandardBenchmarkForPeriod(
      key,
      periodData,
      monthlyEfficiency,
      upphSheet,
      overrides,
      decemberBaseline
    );
  }
  return result;
}
