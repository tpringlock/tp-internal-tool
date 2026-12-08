/**
 * The partner catalogue as an Excel file in the import layout (the B1
 * template, filled): customers in KHACH_HANG, suppliers in NHA_CUNG_CAP.
 * Editing it and importing it back is how codes and details are corrected in
 * bulk; an untouched file imports as "no change". Server side (exceljs).
 */
import { CUSTOMER_SHEET, NO, SUPPLIER_SHEET, YES } from "./partner-sheet";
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

export async function partnerCatalogueBuffer(partners: readonly PartnerValues[]): Promise<Buffer> {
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
  return Buffer.from(await wb.xlsx.writeBuffer());
}
