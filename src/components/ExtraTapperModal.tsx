import React, { useMemo, useState } from 'react';
import { DailyTappingEntryRecord } from '../types';
import {
  calculateMultiSiteProductionIncentives,
  formatCurrency,
  formatDDMMYY,
  formatKg,
  formatNumber
} from '../utils/dataProcessor';
import { formatIsoToSheet1Date } from '../utils/dataEntryStore';
import { Plus, Trash2, UserPlus, X } from 'lucide-react';

interface ExtraTapperModalProps {
  sourceRecord: DailyTappingEntryRecord;
  tapperOptions: string[];
  existingEntries?: DailyTappingEntryRecord[];
  isSaving?: boolean;
  onClose: () => void;
  onConfirm: (
    copies: DailyTappingEntryRecord[],
    lockedIds?: Set<string>
  ) => Promise<void> | void;
}

interface ExtraTapperDraftRow {
  key: string;
  selectedTapper: string;
  useCustomTapper: boolean;
  customTapper: string;
  noOfTrees: string;
  latex: string;
  scrap: string;
  salary: string;
  incentive: string;
  productionIncentive: string;
  productionIncentiveManuallyEdited: boolean;
  excludeProductionIncentive: boolean;
  bata: string;
  groupTappingIncentive: string;
  standByTappingIncentive: string;
  remark: string;
}

function createDraftRow(
  source: DailyTappingEntryRecord,
  copyFullValues: boolean
): ExtraTapperDraftRow {
  const baseSalary = Number(source.salary) || 0;
  return {
    key: `et-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    selectedTapper: '',
    useCustomTapper: false,
    customTapper: '',
    noOfTrees: String(source.noOfTrees || 0),
    latex: copyFullValues ? String(source.latex || 0) : '0',
    scrap: copyFullValues ? String(source.scrap || 0) : '0',
    salary: String(baseSalary),
    incentive: copyFullValues ? String(source.incentive || 0) : '0',
    productionIncentive: '0',
    productionIncentiveManuallyEdited: false,
    excludeProductionIncentive: false,
    bata: copyFullValues ? String(source.bata || 0) : '0',
    groupTappingIncentive: copyFullValues ? String(source.groupTappingIncentive || 0) : '0',
    standByTappingIncentive: copyFullValues ? String(source.standByTappingIncentive || 0) : '0',
    remark: copyFullValues ? source.remark || '' : ''
  };
}

export const ExtraTapperModal: React.FC<ExtraTapperModalProps> = ({
  sourceRecord,
  tapperOptions,
  existingEntries = [],
  isSaving = false,
  onClose,
  onConfirm
}) => {
  const [copyFullValues, setCopyFullValues] = useState<boolean>(true);
  const [rows, setRows] = useState<ExtraTapperDraftRow[]>(() => [
    createDraftRow(sourceRecord, true)
  ]);

  const targetIso = (sourceRecord.isoDate || sourceRecord.date || '').trim().slice(0, 10);

  const resolvedTapperName = (row: ExtraTapperDraftRow) =>
    (row.useCustomTapper ? row.customTapper : row.selectedTapper).trim();

  const rowAllocations = useMemo(() => {
    const sameDayExisting = existingEntries
      .filter(r => (r.isoDate || '').trim().slice(0, 10) === targetIso)
      .map(r => ({
        id: r.id,
        isoDate: r.isoDate,
        tapper: r.tapper,
        siteBlock: r.siteBlock,
        tapping: r.tapping,
        noOfTrees: r.noOfTrees || 0,
        latex: r.latex || 0,
        excludeProductionIncentive: Boolean(r.excludeProductionIncentive)
      }));

    const modalItems = rows.map(row => ({
      id: row.key,
      isoDate: targetIso,
      tapper: resolvedTapperName(row),
      siteBlock: sourceRecord.siteBlock || '',
      tapping: sourceRecord.tapping || '',
      noOfTrees: parseInt(row.noOfTrees, 10) || 0,
      latex: parseFloat(row.latex) || 0,
      excludeProductionIncentive: row.excludeProductionIncentive
    }));

    return calculateMultiSiteProductionIncentives([...sameDayExisting, ...modalItems]);
  }, [existingEntries, targetIso, rows, sourceRecord.siteBlock, sourceRecord.tapping]);

  const getEffectiveProdIncentive = (row: ExtraTapperDraftRow): number => {
    if (row.excludeProductionIncentive) return 0;
    if (row.productionIncentiveManuallyEdited) {
      return parseFloat(row.productionIncentive) || 0;
    }
    return rowAllocations.get(row.key)?.amount ?? 0;
  };

  const handleToggleCopyFullValues = (checked: boolean) => {
    setCopyFullValues(checked);
    setRows(prev =>
      prev.map(row => ({
        ...row,
        latex: checked ? String(sourceRecord.latex || 0) : '0',
        scrap: checked ? String(sourceRecord.scrap || 0) : '0',
        incentive: checked ? String(sourceRecord.incentive || 0) : '0',
        productionIncentive: '0',
        productionIncentiveManuallyEdited: false,
        bata: checked ? String(sourceRecord.bata || 0) : '0',
        groupTappingIncentive: checked
          ? String(sourceRecord.groupTappingIncentive || 0)
          : '0',
        standByTappingIncentive: checked
          ? String(sourceRecord.standByTappingIncentive || 0)
          : '0',
        remark: checked ? sourceRecord.remark || '' : ''
      }))
    );
  };

  const updateRow = (
    rowKey: string,
    updater: (prev: ExtraTapperDraftRow) => ExtraTapperDraftRow
  ) => {
    setRows(prev => prev.map(r => (r.key === rowKey ? updater(r) : r)));
  };

  const handleTreesChange = (rowKey: string, treesVal: string) => {
    updateRow(rowKey, prev => {
      const next = {
        ...prev,
        noOfTrees: treesVal,
        productionIncentiveManuallyEdited: false
      };
      const charge = sourceRecord.tappingChargePerTree;
      if (typeof charge === 'number' && charge > 0) {
        const treesNum = parseInt(treesVal, 10) || 0;
        next.salary = String(Math.round(treesNum * charge * 100) / 100);
      }
      return next;
    });
  };

  const handleAddAnother = () => {
    setRows(prev => [...prev, createDraftRow(sourceRecord, copyFullValues)]);
  };

  const handleRemoveRow = (rowKey: string) => {
    setRows(prev => (prev.length > 1 ? prev.filter(r => r.key !== rowKey) : prev));
  };

  const allRowsValid = useMemo(
    () => rows.length > 0 && rows.every(r => resolvedTapperName(r).length > 0),
    [rows]
  );

  const handleConfirmSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!allRowsValid || isSaving) return;

    const nowTs = Date.now();
    const createdAtIso = new Date().toISOString();
    const isoDateVal = sourceRecord.isoDate || targetIso || sourceRecord.date;
    const formattedDate = formatIsoToSheet1Date(isoDateVal) || sourceRecord.date;
    const lockedIds = new Set<string>();

    const copies: DailyTappingEntryRecord[] = rows.map((row, idx) => {
      const id = `dte-${nowTs}-${idx}-${Math.random().toString(36).slice(2, 6)}`;
      const tapperName = resolvedTapperName(row);
      const treesNum = parseInt(row.noOfTrees, 10) || 0;
      const latexNum = parseFloat(row.latex) || 0;
      const scrapNum = parseFloat(row.scrap) || 0;
      const salaryNum = parseFloat(row.salary) || 0;
      const incentiveNum = parseFloat(row.incentive) || 0;
      const productionIncentiveNum = getEffectiveProdIncentive(row);
      const bataNum = parseFloat(row.bata) || 0;
      const groupTappingIncentiveNum = parseFloat(row.groupTappingIncentive) || 0;
      const standByTappingIncentiveNum = parseFloat(row.standByTappingIncentive) || 0;
      const totalPayout =
        Math.round(
          (salaryNum +
            incentiveNum +
            productionIncentiveNum +
            bataNum +
            groupTappingIncentiveNum +
            standByTappingIncentiveNum) *
            100
        ) / 100;

      if (row.productionIncentiveManuallyEdited && !row.excludeProductionIncentive) {
        lockedIds.add(id);
      }

      return {
        ...sourceRecord,
        id,
        date: formattedDate,
        isoDate: isoDateVal,
        tapper: tapperName,
        noOfTrees: treesNum,
        latex: latexNum,
        scrap: scrapNum,
        salary: salaryNum,
        incentive: incentiveNum,
        productionIncentive: productionIncentiveNum,
        excludeProductionIncentive: row.excludeProductionIncentive,
        bata: bataNum,
        groupTappingIncentive: groupTappingIncentiveNum,
        standByTappingIncentive: standByTappingIncentiveNum,
        totalPayout,
        remark: row.remark.trim(),
        createdAt: createdAtIso
      };
    });

    await onConfirm(copies, lockedIds);
  };

  const sourceTotalPayout =
    sourceRecord.totalPayout ||
    (sourceRecord.salary || 0) +
      (sourceRecord.incentive || 0) +
      (sourceRecord.productionIncentive || 0) +
      (sourceRecord.bata || 0) +
      (sourceRecord.groupTappingIncentive || 0) +
      (sourceRecord.standByTappingIncentive || 0);

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-xs flex items-center justify-center p-4">
      <form
        onSubmit={handleConfirmSubmit}
        className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-2xl w-full p-5 space-y-4 max-h-[90vh] flex flex-col"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-lg bg-blue-600/10 text-blue-700 flex items-center justify-center shrink-0">
              <UserPlus className="w-4 h-4" />
            </div>
            <div>
              <h4 className="text-sm font-bold text-slate-900">
                Add Extra Tapper · Create Copy in Daily Tapping Entry
              </h4>
              <p className="text-xs text-slate-500 mt-0.5">
                Creates a copy of this site&apos;s entry for each extra tapper, calculates pooled same-day production incentive per tapper, and saves to Google Sheets.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
            aria-label="Close Add Extra Tapper dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Source Entry Summary */}
        <div className="bg-slate-50 border border-slate-200 rounded-lg px-3.5 py-2.5 text-xs text-slate-600 flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums">
          <span className="font-semibold text-slate-900">{sourceRecord.siteBlock}</span>
          <span aria-hidden="true">·</span>
          <span>Date: <strong className="text-slate-800">{formatDDMMYY(sourceRecord.isoDate || sourceRecord.date)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Primary Tapper: <strong className="text-slate-800">{sourceRecord.tapper || '—'}</strong></span>
          {sourceRecord.tapping && (
            <>
              <span aria-hidden="true">·</span>
              <span>{[sourceRecord.tapping, sourceRecord.typeOfTapping].filter(Boolean).join(' / ')}</span>
            </>
          )}
          <span aria-hidden="true">·</span>
          <span>Trees: <strong className="text-slate-800">{formatNumber(sourceRecord.noOfTrees || 0)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Latex: <strong className="text-slate-800">{formatKg(sourceRecord.latex || 0)}</strong></span>
          <span aria-hidden="true">·</span>
          <span>Payout: <strong className="text-slate-800">{formatCurrency(sourceTotalPayout)}</strong></span>
        </div>

        <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={copyFullValues}
            onChange={e => handleToggleCopyFullValues(e.target.checked)}
            className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
          />
          <span>
            Copy full entry values (Latex, Scrap, Salary &amp; Allowances) from the original entry
          </span>
        </label>

        {/* Extra Tapper Rows */}
        <div className="overflow-y-auto space-y-3 pr-1">
          {rows.map((row, idx) => {
            const alloc = rowAllocations.get(row.key);
            const effectiveProdInc = getEffectiveProdIncentive(row);
            const rowPayout =
              (parseFloat(row.salary) || 0) +
              (parseFloat(row.incentive) || 0) +
              effectiveProdInc +
              (parseFloat(row.bata) || 0) +
              (parseFloat(row.groupTappingIncentive) || 0) +
              (parseFloat(row.standByTappingIncentive) || 0);
            const tapperChosen = resolvedTapperName(row).length > 0;

            return (
              <div
                key={row.key}
                className="border border-slate-200 rounded-lg p-3.5 space-y-3 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-slate-800">
                    Extra Tapper {rows.length > 1 ? `#${idx + 1}` : ''}
                  </span>
                  <div className="flex items-center gap-3">
                    <span className="text-slate-500 tabular-nums">
                      Copy Payout: <strong className="text-slate-900">{formatCurrency(rowPayout)}</strong>
                    </span>
                    {rows.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveRow(row.key)}
                        className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-800 font-semibold"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Remove</span>
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="block font-semibold text-slate-700">
                        Extra Tapper Name
                      </label>
                      <button
                        type="button"
                        onClick={() =>
                          updateRow(row.key, prev => ({
                            ...prev,
                            useCustomTapper: !prev.useCustomTapper,
                            productionIncentiveManuallyEdited: false
                          }))
                        }
                        className="text-[11px] font-semibold text-blue-600 hover:text-blue-800"
                      >
                        {row.useCustomTapper ? 'Choose from list' : 'Type new name'}
                      </button>
                    </div>
                    {row.useCustomTapper ? (
                      <input
                        type="text"
                        required
                        placeholder="Enter extra tapper name"
                        value={row.customTapper}
                        onChange={e =>
                          updateRow(row.key, prev => ({
                            ...prev,
                            customTapper: e.target.value,
                            productionIncentiveManuallyEdited: false
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      />
                    ) : (
                      <select
                        required
                        value={row.selectedTapper}
                        onChange={e =>
                          updateRow(row.key, prev => ({
                            ...prev,
                            selectedTapper: e.target.value,
                            productionIncentiveManuallyEdited: false
                          }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                      >
                        <option value="">Select Extra Tapper</option>
                        {tapperOptions.map(opt => (
                          <option key={opt} value={opt}>
                            {opt}
                            {sourceRecord.tapper &&
                            opt.toLowerCase() === sourceRecord.tapper.trim().toLowerCase()
                              ? ' (Primary)'
                              : ''}
                          </option>
                        ))}
                      </select>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Remark</label>
                    <input
                      type="text"
                      placeholder="Optional note (e.g. Extra tapper)"
                      value={row.remark}
                      onChange={e =>
                        updateRow(row.key, prev => ({ ...prev, remark: e.target.value }))
                      }
                      className="w-full px-3 py-2 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 focus:outline-none focus:border-blue-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">No. of Trees</label>
                    <input
                      type="number"
                      min="0"
                      step="1"
                      value={row.noOfTrees}
                      onChange={e => handleTreesChange(row.key, e.target.value)}
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Latex (Kg)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.latex}
                      onChange={e =>
                        updateRow(row.key, prev => ({
                          ...prev,
                          latex: e.target.value,
                          productionIncentiveManuallyEdited: false
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Scrap (Kg)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.scrap}
                      onChange={e =>
                        updateRow(row.key, prev => ({ ...prev, scrap: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="block font-semibold text-slate-700">Base Salary (₹)</label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={row.salary}
                      onChange={e =>
                        updateRow(row.key, prev => ({ ...prev, salary: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600"
                    />
                  </div>
                  <div className="space-y-1 col-span-2 sm:col-span-1">
                    <div className="flex items-center justify-between gap-1">
                      <label className="block font-semibold text-slate-700">Prod. Inc. (₹)</label>
                      {row.productionIncentiveManuallyEdited &&
                        !row.excludeProductionIncentive &&
                        alloc?.ruleApplied && (
                          <button
                            type="button"
                            onClick={() =>
                              updateRow(row.key, prev => ({
                                ...prev,
                                productionIncentiveManuallyEdited: false
                              }))
                            }
                            className="text-[10px] font-semibold text-blue-600 hover:text-blue-800"
                          >
                            Auto
                          </button>
                        )}
                    </div>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      disabled={row.excludeProductionIncentive}
                      value={
                        row.excludeProductionIncentive
                          ? '0'
                          : row.productionIncentiveManuallyEdited
                          ? row.productionIncentive
                          : String(effectiveProdInc)
                      }
                      onChange={e =>
                        updateRow(row.key, prev => ({
                          ...prev,
                          productionIncentive: e.target.value,
                          productionIncentiveManuallyEdited: true
                        }))
                      }
                      className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-300 rounded-lg text-slate-900 tabular-nums focus:outline-none focus:border-blue-600 disabled:bg-slate-100 disabled:text-slate-400"
                    />
                    <label className="inline-flex items-center gap-1 text-[10px] font-medium text-slate-600 cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={row.excludeProductionIncentive}
                        onChange={e =>
                          updateRow(row.key, prev => ({
                            ...prev,
                            excludeProductionIncentive: e.target.checked,
                            productionIncentiveManuallyEdited: false
                          }))
                        }
                        className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                      />
                      <span>Exclude</span>
                    </label>
                  </div>
                </div>

                {tapperChosen && !row.excludeProductionIncentive && alloc?.ruleApplied && (
                  <p className="text-[11px] text-slate-600 tabular-nums">
                    {alloc.poolType === 'site' ? (
                      <span className="text-blue-700">
                        {alloc.ruleApplied} site pool ({alloc.tapperCount} tappers ·{' '}
                        {formatNumber(alloc.totalTrees)} trees · {formatKg(alloc.totalLatex)} ·{' '}
                        {alloc.yieldPercent.toFixed(2)}%): Site Total ₹{alloc.totalPoolAmount} → Share ₹
                        {alloc.amount}
                      </span>
                    ) : alloc.siteCount > 1 ? (
                      <span className="text-blue-700">
                        {alloc.ruleApplied} pooled ({alloc.siteCount} same-day sites ·{' '}
                        {formatNumber(alloc.totalTrees)} trees · {formatKg(alloc.totalLatex)} ·{' '}
                        {alloc.yieldPercent.toFixed(2)}%): Total ₹{alloc.totalPoolAmount} → Share ₹
                        {alloc.amount}
                      </span>
                    ) : (
                      <span>
                        {alloc.ruleApplied}: {alloc.yieldPercent.toFixed(1)}% of trees → Auto ₹
                        {alloc.amount}
                      </span>
                    )}
                  </p>
                )}
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-slate-100">
          <button
            type="button"
            onClick={handleAddAnother}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Another Extra Tapper</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!allRowsValid || isSaving}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <UserPlus className="w-3.5 h-3.5" />
              <span>
                {isSaving
                  ? 'Saving Copy...'
                  : `Create ${rows.length} Copy ${
                      rows.length === 1 ? 'Entry' : 'Entries'
                    } in Daily Tapping Sheet`}
              </span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
