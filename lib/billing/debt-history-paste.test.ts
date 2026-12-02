import { describe, expect, it } from "vitest";
import { parseDebtHistoryPaste, parsePastedAmount, parsePastedDate } from "./debt-history-paste";

describe("parsePastedDate", () => {
  it("reads dd/mm/yyyy, ISO, Excel mm-dd-yy and serial numbers", () => {
    expect(parsePastedDate("11/12/2025")).toBe("2025-12-11");
    expect(parsePastedDate("2025-12-11")).toBe("2025-12-11");
    expect(parsePastedDate("12-11-25")).toBe("2025-12-11");
    expect(parsePastedDate("46002")).toBe("2025-12-11");
    expect(parsePastedDate("")).toBeNull();
  });
  it("rejects what is not a date", () => {
    expect(parsePastedDate("31/02/2026")).toBeUndefined();
    expect(parsePastedDate("Cộng")).toBeUndefined();
  });
});

describe("parsePastedAmount", () => {
  it("drops any thousands separator", () => {
    expect(parsePastedAmount("30,768,025")).toBe(30_768_025);
    expect(parsePastedAmount("500.000.000")).toBe(500_000_000);
    expect(parsePastedAmount(" 1 000 ")).toBe(1000);
    expect(parsePastedAmount("(1.000)")).toBe(-1000);
    expect(parsePastedAmount("-")).toBeNull();
  });
});

describe("parseDebtHistoryPaste", () => {
  it("reads the Ngày tháng | Nội dung | Số tiền columns, skips section rows and totals", () => {
    const text = [
      "05-15-25\tGiá trị cho thuê theo hóa đơn số 00000360\t30,768,025",
      "\tSố phát sinh giảm trong kỳ\t6,669,718,777",
      "2\t13/02/2026\tViệt Panel thanh toán tiền thuê TBXD\t30.768.025",
      "",
      "Cộng\t\t",
      "xx/yy\tsomething\t5",
    ].join("\r\n");
    expect(parseDebtHistoryPaste(text)).toEqual({
      lines: [
        { happened_on: "2025-05-15", doc_no: "00000360", description: "", amount: 30_768_025 },
        { happened_on: "2026-02-13", doc_no: "", description: "Việt Panel thanh toán tiền thuê TBXD", amount: 30_768_025 },
      ],
      skipped: [2, 5, 6],
    });
  });
});
