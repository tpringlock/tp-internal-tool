/**
 * The partner catalogue as an Excel file in the import layout (the B1
 * template, filled): customers in KHACH_HANG, suppliers in NHA_CUNG_CAP,
 * construction sites in CONG_TRINH (with the first linked contract's
 * warehouse and terms, so the sheet links and compares cleanly on import).
 * Editing it and importing it back is how codes and details are corrected in
 * bulk; an untouched file imports as "no change". Server side (exceljs).
 */
import { CUSTOMER_SHEET, NO, SITE_COLUMNS, SITE_SHEET, SUPPLIER_SHEET, YES } from "./partner-sheet";
import { siteStatusText, type ExistingSite, type SiteContract } from "./site-match";
import { codeKey } from "./partner-fields";
import { buildPartnerTemplate } from "./partner-template";
import { sheetColumns } from "./partner-import";
import { TEMPLATE_TO_FIELD, type PartnerValues } from "./partner-fields";

function cellValue(p: PartnerValues, key: string): string {
  const field = TEMPLATE_TO_FIELD[key];
  if (!field) return "";
  const v = p[field];
  if (typeof v === "boolean") return v ? YES : NO;
  return v ?? "";
}

type Cell = string | number | Date;

/** "2026-07-20" -> the date at UTC midnight (Excel date cell, read back as 20/07/2026). */
const excelDate = (iso: string) => new Date(`${iso}T00:00:00Z`);

/**
 * CONG_TRINH rows: one per site (sorted by partner code, then site code), with
 * the site's first contract (by code) when it has any.
 */
export function siteSheetRows(
  partners: readonly (PartnerValues & { id: string })[],
  sites: readonly ExistingSite[],
  contracts: readonly SiteContract[],
): Partial<Record<string, Cell>>[] {
  const partnerById = new Map(partners.map((p) => [p.id, p]));
  const contractOf = new Map<string, SiteContract>();
  for (const c of [...contracts].sort((a, b) => a.code.localeCompare(b.code))) {
    if (c.project_id && !contractOf.has(c.project_id)) contractOf.set(c.project_id, c);
  }
  return sites
    .flatMap((s) => {
      const p = partnerById.get(s.client_id);
      return p ? [{ s, p }] : [];
    })
    .sort((a, b) => codeKey(a.p.code).localeCompare(codeKey(b.p.code)) || a.s.code.localeCompare(b.s.code))
    .map(({ s, p }) => {
      const row: Partial<Record<string, Cell>> = {
        ma_kh: p.code,
        ma_cong_trinh: s.code,
        ten_cong_trinh: s.name,
        dia_chi: s.address ?? "",
        trang_thai: siteStatusText(s.status),
      };
      const c = contractOf.get(s.id);
      if (c) {
        row.misa_kho = c.misa_kho;
        row.so_hop_dong = c.contract_no;
        if (c.contract_date) row.ngay_ky = excelDate(c.contract_date);
        if (c.contract_start) row.ngay_bat_dau = excelDate(c.contract_start);
        row.ngay_dau_ky = c.period_start_day;
        row.tinh_ngay_giao = c.count_delivery_day ? YES : NO;
        row.tinh_ngay_tra = c.count_return_day ? YES : NO;
      }
      return row;
    });
}

export async function partnerCatalogueBuffer(
  partners: readonly (PartnerValues & { id: string })[],
  sites: readonly ExistingSite[] = [],
  contracts: readonly SiteContract[] = [],
): Promise<Buffer> {
  const wb = buildPartnerTemplate();
  const sorted = [...partners].sort((a, b) => a.code.localeCompare(b.code, "vi"));
  for (const [sheet, rows] of [
    [CUSTOMER_SHEET, sorted.filter((p) => p.is_customer)],
    [SUPPLIER_SHEET, sorted.filter((p) => p.is_supplier)],
  ] as const) {
    const ws = wb.getWorksheet(sheet)!;
    const columns = sheetColumns(sheet);
    rows.forEach((p, i) => {
      const row = ws.getRow(i + 2);
      columns.forEach((c, j) => {
        const v = cellValue(p, c.key);
        if (v !== "") row.getCell(j + 1).value = v;
      });
      row.commit();
    });
  }
  const ws = wb.getWorksheet(SITE_SHEET)!;
  siteSheetRows(partners, sites, contracts).forEach((values, i) => {
    const row = ws.getRow(i + 2);
    SITE_COLUMNS.forEach((c, j) => {
      const v = values[c.key];
      if (v !== undefined && v !== "") row.getCell(j + 1).value = v;
    });
    row.commit();
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}
