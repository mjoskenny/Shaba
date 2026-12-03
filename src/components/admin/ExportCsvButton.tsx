import { downloadCsv, type CsvCell } from "../../lib/csv";
import AdminIcon from "./AdminIcon";
import { useLanguage } from "../../lib/i18n";

type Props = {
  filename: string;
  headers: string[];
  rows: CsvCell[][];
  className?: string;
};

export default function ExportCsvButton({ filename, headers, rows, className = "" }: Props) {
  const { t } = useLanguage();
  return <button type="button" onClick={() => downloadCsv(filename, headers.map(t), rows)} className={`admin-table-action ${className}`.trim()}>
    <AdminIcon name="download" size={14}/> {t("Export CSV")}
  </button>;
}


