/**
 * Small helpers on the XML parts of an .xlsx package, for what ExcelJS
 * changes when it writes a workbook back. Kept free of ExcelJS / zip so they
 * can be unit-tested; the zip glue is in hstt-template.ts.
 */

function decodeXml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

const attr = (attrs: string, name: string) => attrs.match(new RegExp(`(?:^|\\s)${name}="([^"]*)"`))?.[1];

/** Each sheet of workbook.xml with the zip path of its part (from workbook.xml.rels). */
export function sheetPaths(workbookXml: string, relsXml: string): { name: string; path: string }[] {
  const targets = new Map<string, string>();
  for (const m of relsXml.matchAll(/<Relationship\b([^>]*?)\/?>/g)) {
    const id = attr(m[1], "Id");
    const target = attr(m[1], "Target");
    if (id && target) targets.set(id, target.startsWith("/") ? target.slice(1) : `xl/${target}`);
  }
  const out: { name: string; path: string }[] = [];
  for (const m of workbookXml.matchAll(/<sheet\b([^>]*?)\/?>/g)) {
    const name = attr(m[1], "name");
    const path = targets.get(attr(m[1], "r:id") ?? "");
    if (name !== undefined && path) out.push({ name: decodeXml(name), path });
  }
  return out;
}

/** Whether a sheet's <sheetFormatPr> fixes the height of rows without their own height. */
export function hasDefaultCustomHeight(sheetXml: string): boolean {
  const pr = sheetXml.match(/<sheetFormatPr\b[^>]*>/)?.[0] ?? "";
  return /\scustomHeight="(1|true)"/.test(pr);
}

/**
 * Drop customHeight from <sheetFormatPr>. ExcelJS adds it whenever the
 * default row height is not 15 (most Vietnamese templates use 15,75): Excel
 * then stops growing rows of wrapped text, and lines print on top of each
 * other ("Căn cứ xác định" of the Thacons HSTT).
 */
export function withoutDefaultCustomHeight(sheetXml: string): string {
  return sheetXml.replace(/<sheetFormatPr\b[^>]*>/, (pr) => pr.replace(/\scustomHeight="(1|true)"/, ""));
}

/**
 * Make the rows of every print area absolute. ExcelJS writes "$A1:$J42"
 * (row refs relative): LibreOffice then ignores the area and prints the whole
 * sheet (the Thacons cover printed its "Ghi chú" row on a page of its own).
 */
export function absolutePrintAreas(workbookXml: string): string {
  return workbookXml.replace(
    /(<definedName\b[^>]*\bname="_xlnm\.Print_Area"[^>]*>)([^<]*)(<\/definedName>)/g,
    (_m, open: string, ref: string, close: string) =>
      open + ref.replace(/\$([A-Z]{1,3})(\d+)/g, (_r, col: string, row: string) => "$" + col + "$" + row) + close,
  );
}
