/**
 * Read the CONG_TRINH sheet (B4) of the partner catalogue file into raw rows.
 * Matching is site-match.ts. Server side (exceljs).
 */
import { SITE_COLUMNS, SITE_SHEET } from "./partner-sheet";
import { readTemplateSheet } from "./partner-import";
import { SITE_FIELDS, type SiteField, type SiteSheetData } from "./site-match";

const KEYS = new Set<string>(SITE_FIELDS);

export function readSiteSheet(data: ArrayBuffer | Buffer | Uint8Array): Promise<SiteSheetData> {
  return readTemplateSheet<SiteField>(data, SITE_SHEET, SITE_COLUMNS, (k) => (KEYS.has(k) ? (k as SiteField) : undefined));
}
