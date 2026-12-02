import type { DebtHistoryLine } from "../hstt-ledger";

/**
 * The hand-made sheet DCCN of HSTT T10.2026 Việt Panel: the 9 invoices and 13
 * payments kept by hand up to 08/2026 (= opening_debt 2.906.447.532), then T09
 * and T10 from the app.
 */
export const VIETPANEL_HISTORY: DebtHistoryLine[] = [
  ["2025-05-15", "00000360", 30_768_025],
  ["2025-06-06", "00000035", 884_490_707],
  ["2025-07-21", "00000074", 658_759_883],
  ["2025-07-21", "00000109", 1_284_088_006],
  ["2025-09-10", "00000139", 1_426_564_386],
  ["2025-10-03", "00000174", 1_325_047_770],
  ["2025-11-11", "00000200", 1_210_462_443],
  ["2025-12-09", "00000237", 926_699_556],
  ["2026-01-09", "00000277", 890_505_769],
]
  .map(([date, docNo, amount]): DebtHistoryLine => ({ kind: "invoice", date: date as string, docNo: docNo as string, text: "", amount: amount as number }))
  .concat(
    (
      [
        ["2026-02-13", 30_768_025],
        ["2026-04-08", 442_245_354],
        ["2026-04-10", 442_245_354],
        ["2026-04-20", 575_680_280],
        ["2026-05-29", 83_079_603],
        ["2026-05-29", 406_920_397],
        ["2026-06-29", 300_000_000],
        ["2026-07-07", 1_500_000_000],
        ["2026-07-15", 400_000_000],
        ["2026-08-15", 400_000_000],
        ["2026-08-18", 100_000_000],
        ["2026-08-25", 150_000_000],
        ["2026-08-26", 900_000_000],
      ] as const
    ).map(([date, amount]): DebtHistoryLine => ({ kind: "payment", date, docNo: "", text: "Việt Panel thanh toán tiền thuê TBXD", amount })),
  );
