import { describe, it, expect, vi, afterEach } from "vitest";
import { exportCSV } from "./csv";

const origCreateObjectURL = URL.createObjectURL;
const origRevokeObjectURL = URL.revokeObjectURL;

async function captureExportedCsv(
  headers: string[],
  rows: (string | number)[][][]
): Promise<string> {
  let capturedBlob: Blob | null = null;
  URL.createObjectURL = vi.fn((obj: Blob | MediaSource) => {
    capturedBlob = obj as Blob;
    return "blob:mock";
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});

  exportCSV("report.csv", headers, rows);

  expect(capturedBlob).not.toBeNull();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const buf = reader.result as ArrayBuffer;
      resolve(new TextDecoder("utf-8", { ignoreBOM: true }).decode(buf));
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(capturedBlob!);
  });
}

describe("exportCSV", () => {
  afterEach(() => {
    URL.createObjectURL = origCreateObjectURL;
    URL.revokeObjectURL = origRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("exports normal strings and preserves positive and negative numbers", async () => {
    const csv = await captureExportedCsv(
      ["نام", "مبلغ", "تعدیل"],
      [[["فروشگاه نمونه", 150000, -2500]]]
    );
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv.slice(1)).toBe("نام,مبلغ,تعدیل\nفروشگاه نمونه,150000,-2500");
  });

  it("quotes strings containing commas, double quotes, newlines, and carriage returns", async () => {
    const csv = await captureExportedCsv(
      ["ستون"],
      [[["a,b"]], [['say "hi"']], [["line1\nline2"]], [["line1\rline2"]]]
    );
    expect(csv.slice(1)).toBe(
      'ستون\n"a,b"\n"say ""hi"""\n"line1\nline2"\n"line1\rline2"'
    );
  });

  it("neutralizes formula-injection payloads in string cells and headers", async () => {
    const csv = await captureExportedCsv(
      ["=HEADER", "مقدار"],
      [
        [["=CMD|' /C calc'!A0", "+1+1"]],
        [["-2+3", "@SUM(1+1)"]],
        [["\t=1+1", "  \t =2+2"]],
        [["  +10", "\r=3+3"]],
      ]
    );
    expect(csv.slice(1)).toBe(
      [
        "'=HEADER,مقدار",
        "'=CMD|' /C calc'!A0,'+1+1",
        "'-2+3,'@SUM(1+1)",
        "'\t=1+1,'  \t =2+2",
        "'  +10,\"'\r=3+3\"",
      ].join("\n")
    );
  });

  it("neutralizes formula payloads that also require CSV quoting", async () => {
    const csv = await captureExportedCsv(
      ["متن"],
      [[['=HYPERLINK("https://example.com","click")']]]
    );
    expect(csv.slice(1)).toBe(
      'متن\n"\'=HYPERLINK(""https://example.com"",""click"")"'
    );
  });
});
