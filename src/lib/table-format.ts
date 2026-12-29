import { formatNumberCell, sumNullable } from "./constants";
import type { Branch, ProductRow, SalesEntry, ShiftType } from "./types";

export function formatRowUnit(row: ProductRow): string {
  return row.value_count === 2
    ? `${row.unit1} / ${row.unit2 ?? "บาท"}`
    : row.unit1;
}

export function getShiftRowValues(
  entryMap: Map<string, SalesEntry>,
  submissionSet: Set<string>,
  branchCode: string,
  shift: ShiftType,
  row: ProductRow
): { val1: number | null | undefined; val2: number | null | undefined } {
  const direct = entryMap.get(`${branchCode}:${shift}:${row.id}`);
  if (shift !== "total" || submissionSet.has(`${branchCode}:total`)) {
    return {
      val1: direct?.val1,
      val2: row.value_count === 2 ? direct?.val2 : null,
    };
  }
  return {
    val1: sumNullable([
      entryMap.get(`${branchCode}:morning:${row.id}`)?.val1,
      entryMap.get(`${branchCode}:afternoon:${row.id}`)?.val1,
      entryMap.get(`${branchCode}:night:${row.id}`)?.val1,
    ]),
    val2:
      row.value_count === 2
        ? sumNullable([
            entryMap.get(`${branchCode}:morning:${row.id}`)?.val2,
            entryMap.get(`${branchCode}:afternoon:${row.id}`)?.val2,
            entryMap.get(`${branchCode}:night:${row.id}`)?.val2,
          ])
        : null,
  };
}

export function formatShiftRowCell(
  entryMap: Map<string, SalesEntry>,
  submissionSet: Set<string>,
  branchCode: string,
  shift: ShiftType,
  row: ProductRow
): string {
  const { val1, val2 } = getShiftRowValues(
    entryMap,
    submissionSet,
    branchCode,
    shift,
    row
  );
  if (row.value_count === 1) {
    return formatNumberCell(val1);
  }
  return `${formatNumberCell(val1)} / ${formatNumberCell(val2)}`;
}

export function buildDailyBranchTableMatrix(
  branches: Branch[],
  rows: ProductRow[],
  entryMap: Map<string, SalesEntry>,
  submissionSet: Set<string>,
  shift: ShiftType
): string[][] {
  const header = [
    "รายการสินค้า",
    "หน่วย",
    ...branches.map((b) => `สาขา ${b.branch_code}`),
  ];
  const body = rows.map((row) => [
    row.name,
    formatRowUnit(row),
    ...branches.map((b) =>
      formatShiftRowCell(entryMap, submissionSet, b.branch_code, shift, row)
    ),
  ]);
  return [header, ...body];
}
