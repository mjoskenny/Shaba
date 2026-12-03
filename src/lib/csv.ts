export type CsvCell = string | number | boolean | null | undefined;

export function downloadCsv(filename: string, headers: string[], rows: CsvCell[][]) {
  const escapeCell = (value: CsvCell) => {
    let text = String(value ?? "");
    if (typeof value === "string" && /^[=+@\-]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const contents = [headers, ...rows].map((row) => row.map(escapeCell).join(",")).join("\r\n");
  const blob = new Blob(["\uFEFF", contents], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename.endsWith(".csv") ? filename : `${filename}.csv`;
  link.click();
  URL.revokeObjectURL(url);
}
