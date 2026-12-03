import { useEffect, useRef, useState } from "react";
import { downloadCsv } from "../../lib/csv";
import AdminIcon from "./AdminIcon";

export default function ExportVisibleTableButton({ scope = "section" }: { scope?: "section" | "main" }) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [table, setTable] = useState<HTMLTableElement | null>(null);

  useEffect(() => {
    const siblingExport = Array.from(rootRef.current?.parentElement?.querySelectorAll("button") ?? [])
      .some((button) => button.textContent?.includes("Export CSV"));
    if (siblingExport) return;
    const owner = scope === "main" ? rootRef.current?.closest("main") : rootRef.current?.closest("section");
    if (!owner) return;
    const updateTable = () => setTable(owner.querySelector("table"));
    updateTable();
    const observer = new MutationObserver(updateTable);
    observer.observe(owner, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [scope]);

  const headers = Array.from(table?.querySelectorAll("thead th") ?? [])
    .map((cell) => cell.textContent?.trim() ?? "")
    .map((label, index) => ({ label, index }))
    .filter(({ label }) => !/^(actions?|view)$/i.test(label));
  const rows = Array.from(table?.querySelectorAll("tbody tr") ?? []).map((row) => headers.map(({ index }) => {
    const cell = row.children[index] as HTMLElement | undefined;
    if (!cell) return "";
    const select = cell.querySelector("select");
    return select?.selectedOptions[0]?.textContent?.trim() || cell.innerText.trim().replace(/\s+/g, " ");
  }));
  const section = table?.closest("section");
  const title = section?.querySelector("h2, h3")?.textContent?.trim() || "admin-table";
  const filename = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "admin-table";

  return <span ref={rootRef}>{table && <button type="button" onClick={() => downloadCsv(filename, headers.map(({ label }) => label), rows)} className="admin-table-action">
    <AdminIcon name="download" size={14}/> Export CSV
  </button>}</span>;
}


