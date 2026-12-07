/**
 * Regenerate the partner catalogue template docs/mau-danh-muc-doi-tac.xlsx
 * (customers, construction sites, suppliers) from code: layout and guide in
 * lib/partners/partner-sheet.ts, formats and validation rules in
 * lib/partners/partner-template.ts.
 *
 *   npx tsx scripts/make-partner-template.mts [output.xlsx]
 *
 * partner-template.test.ts checks that the committed file matches what this
 * script produces.
 */
import { writeFileSync } from "node:fs";
import { partnerTemplateBuffer } from "../lib/partners/partner-template";

const out = process.argv[2] ?? "docs/mau-danh-muc-doi-tac.xlsx";
writeFileSync(out, await partnerTemplateBuffer());
console.log(`Đã ghi ${out}.`);
