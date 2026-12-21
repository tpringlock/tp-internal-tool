/**
 * Defined names left over in customer workbooks. Hand-made files copied from
 * sheet to sheet for years collect thousands of names nobody uses (Thacons'
 * HSTT: 3.867 names covering ~22 million cells, some Korean). ExcelJS builds
 * a cell matrix for every name on load, so such a 60 KB file needs more than
 * the 1.7 GB heap of a Vercel function and the process aborts (OOM).
 *
 * pruneDefinedNames drops the names no formula, data validation, conditional
 * format or kept name refers to. Print areas / print titles (_xlnm.*) and
 * every name in use stay, so the generated file computes and prints as
 * before. Kept free of ExcelJS / zip so it can be unit-tested.
 */

const DEFINED_NAME_RE = /<definedName\b([^>]*)>([\s\S]*?)<\/definedName>|<definedName\b[^>]*\/>/g;
/** Formula text inside worksheet XML: cell formulas, data validations, conditional formats. */
const FORMULA_RE = /<(f|formula|formula1|formula2)\b[^>]*>([\s\S]*?)<\/\1>/g;
/** A name token: letters (any script), digits, "_", ".", "\". */
const TOKEN_RE = /[\p{L}_\\][\p{L}\p{N}_.\\]*/gu;

function decodeXml(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

/** Lower-cased name-like tokens of a formula, string literals and quoted sheet names left out. */
export function formulaTokens(formula: string): string[] {
  const text = decodeXml(formula).replace(/"[^"]*"/g, " ").replace(/'[^']*'/g, " ");
  return [...text.matchAll(TOKEN_RE)].map((m) => m[0].toLowerCase());
}

function nameOf(attrs: string): string | null {
  const m = attrs.match(/\bname="([^"]*)"/);
  return m ? decodeXml(m[1]) : null;
}

export interface PrunedNames {
  /** workbook.xml without the unused names (unchanged when nothing was dropped). */
  xml: string;
  kept: number;
  removed: number;
}

/**
 * Drop the defined names of `workbookXml` that nothing uses. `sheetXmls`:
 * every worksheet part, searched for formulas.
 */
export function pruneDefinedNames(workbookXml: string, sheetXmls: string[]): PrunedNames {
  const defs = [...workbookXml.matchAll(DEFINED_NAME_RE)].map((m) => ({
    name: nameOf(m[1] ?? m[0]),
    value: m[2] ?? "",
  }));
  if (defs.length === 0) return { xml: workbookXml, kept: 0, removed: 0 };

  const used = new Set<string>();
  for (const xml of sheetXmls) {
    for (const m of xml.matchAll(FORMULA_RE)) for (const tok of formulaTokens(m[2])) used.add(tok);
  }
  // Keep names in use, then the names those names refer to, until stable.
  const keep = new Set<number>();
  let grew = true;
  while (grew) {
    grew = false;
    defs.forEach((d, i) => {
      if (keep.has(i)) return;
      const name = d.name?.toLowerCase() ?? "";
      if (!d.name || name.startsWith("_xlnm.") || used.has(name)) {
        keep.add(i);
        for (const tok of formulaTokens(d.value)) used.add(tok);
        grew = true;
      }
    });
  }
  const removed = defs.length - keep.size;
  if (removed === 0) return { xml: workbookXml, kept: keep.size, removed: 0 };

  let i = 0;
  let xml = workbookXml.replace(DEFINED_NAME_RE, (whole) => (keep.has(i++) ? whole : ""));
  xml = xml.replace(/<definedNames>\s*<\/definedNames>|<definedNames\/>/g, "");
  return { xml, kept: keep.size, removed };
}
