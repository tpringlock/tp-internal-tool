import ExcelJS from "exceljs";
import {
  ADVANCE_SHEET,
  CONTRACT_GUIDE_LINES,
  CONTRACT_GUIDE_SHEET,
  CONTRACT_GUIDE_TITLE,
  CONTRACT_SHEET,
  DEBT_SHEET,
  SHEET_COLUMNS,
  TRANSPORT_SHEET,
  cellText,
  type ContractBookSheet,
} from "./contract-sheet";
import type { ExistingContract, ImportClient } from "./contract-import";
import { addPriceSheet, type PriceExportRow } from "./price-export";

/**
 * Excel export of whole contracts in exactly the import layout
 * (contract-sheet.ts): export, edit, import again. With no contract it is
 * the empty template. Server side (exceljs).
 */

const BORDER_COLOR = { argb: "FF999999" };
const THIN: Partial<ExcelJS.Borders> = {
  top: { style: "thin", color: BORDER_COLOR },
  left: { style: "thin", color: BORDER_COLOR },
  bottom: { style: "thin", color: BORDER_COLOR },
  right: { style: "thin", color: BORDER_COLOR },
};

type Value = string | number | boolean | null;

function addSheet(wb: ExcelJS.Workbook, sheet: ContractBookSheet, rows: readonly Record<string, Value>[]) {
  const cols = SHEET_COLUMNS[sheet];
  const ws = wb.addWorksheet(sheet, { views: [{ state: "frozen", ySplit: 1, xSplit: 1, topLeftCell: "B2", activeCell: "A1" }] });
  ws.columns = cols.map((c) => ({ width: c.width }));
  const header = ws.getRow(1);
  header.height = 32;
  cols.forEach((c, i) => {
    const cell = header.getCell(i + 1);
    cell.value = c.header;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.required ? "FF1F4E79" : "FF5B7FA6" } };
    cell.border = THIN;
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  });
  rows.forEach((r, i) => {
    const row = ws.getRow(i + 2);
    cols.forEach((c, j) => {
      const cell = row.getCell(j + 1);
      const v = r[c.key] ?? null;
      if (v === null || v === "") cell.value = null;
      else if (c.kind === "money" || c.kind === "int" || c.kind === "percent") cell.value = Number(v);
      else cell.value = cellText(c.kind, v);
      if (c.kind === "money") cell.numFmt = "#,##0";
      cell.border = THIN;
    });
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: Math.max(rows.length + 1, 1), column: cols.length } };
  return ws;
}

export interface ContractExportData {
  contracts: readonly ExistingContract[];
  clients: readonly ImportClient[];
  /** Price rows of these contracts (DON_GIA); omitted for the template. */
  prices?: readonly PriceExportRow[];
}

export function buildContractWorkbook(data: ContractExportData): ExcelJS.Workbook {
  const wb = new ExcelJS.Workbook();
  const clientById = new Map(data.clients.map((c) => [c.id, c]));

  const guide = wb.addWorksheet(CONTRACT_GUIDE_SHEET);
  guide.columns = [{ width: 150 }];
  guide.getCell("A1").value = CONTRACT_GUIDE_TITLE;
  guide.getCell("A1").font = { bold: true, size: 13 };
  CONTRACT_GUIDE_LINES.forEach((text, i) => {
    guide.getCell(i + 3, 1).value = text;
  });

  const contracts = [...data.contracts].sort((a, b) => a.misa_kho.localeCompare(b.misa_kho, "vi"));
  addSheet(
    wb,
    CONTRACT_SHEET,
    contracts.map((c) => {
      const h = c.hstt;
      const client = h?.client_id ? clientById.get(h.client_id) : undefined;
      return {
        misa_kho: c.misa_kho,
        misa_kho_name: c.misa_kho_name,
        code: c.code,
        contract_no: c.contract_no,
        customer_name: c.customer_name,
        project_name: c.project_name,
        period_start_day: c.period_start_day,
        contract_start: c.contract_start,
        count_delivery_day: c.count_delivery_day,
        count_return_day: c.count_return_day,
        active: c.active,
        client: client ? client.code : null,
        contract_type: h?.contract_type ?? null,
        contract_date: h?.contract_date ?? null,
        du_an_ten: h?.du_an_ten ?? null,
        du_an_dia_chi: h?.du_an_dia_chi ?? null,
        can_cu_override: h?.can_cu_override ?? null,
        vat_percent: h ? h.vat_percent : null,
        opening_debt_month: h?.opening_debt_month ?? null,
        opening_debt: h?.opening_debt ?? null,
        advances_note: h?.advances_note ?? null,
      };
    }),
  );
  addSheet(
    wb,
    TRANSPORT_SHEET,
    contracts.flatMap((c) => c.transport.map((t) => ({ misa_kho: c.misa_kho, ...t }))),
  );
  addSheet(
    wb,
    ADVANCE_SHEET,
    contracts.flatMap((c) => c.advances.map((a) => ({ misa_kho: c.misa_kho, paid_on: a.paid_on, amount: a.amount }))),
  );
  addSheet(
    wb,
    DEBT_SHEET,
    contracts.flatMap((c) =>
      [...c.debt.filter((d) => d.kind === "invoice"), ...c.debt.filter((d) => d.kind === "payment")].map((d) => ({
        misa_kho: c.misa_kho,
        kind: d.kind,
        happened_on: d.happened_on,
        doc_no: d.doc_no,
        description: d.description,
        amount: d.amount,
      })),
    ),
  );
  addPriceSheet(wb, data.prices ?? [], ["misa_kho_name", "contract_no", "customer_name"]);
  return wb;
}

export async function contractWorkbookBuffer(data: ContractExportData): Promise<Buffer> {
  return Buffer.from(await buildContractWorkbook(data).xlsx.writeBuffer());
}
