import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import { useCopyToClipboard } from "@/common/hooks/useCopyToClipboard.js";

const splitRow = row => row.split(",").map(cell => cell.trim());

const asText = (rows) => {
    const widths = rows[0].map((_, column) => Math.max(...rows.map(row => (row[column] || "").length)));
    const line = row => `| ${widths.map((width, column) => (row[column] || "").padEnd(width)).join(" | ")} |`;
    return [line(rows[0]), `|${widths.map(width => "-".repeat(width + 2)).join("|")}|`, ...rows.slice(1).map(line)].join("\n");
};

export const TableDialog = ({ open, onClose, tableData }) => {
    const { t } = useTranslation();
    const copyToClipboard = useCopyToClipboard();
    if (!tableData) return null;

    const [headers = [], ...rows] = (tableData.data || []).map(splitRow);
    const copyButtons = <>
        <Button type="secondary" text={t("servers.scriptDialogs.copyAsText")} onClick={() => copyToClipboard(asText([headers, ...rows]))} />
        <Button type="secondary" text={t("servers.scriptDialogs.copyAsCsv")} onClick={() => copyToClipboard([headers, ...rows].map(row => row.join(",")).join("\n"))} />
    </>;

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame size="full" title={tableData.title} onCancel={onClose} extra={rows.length > 0 && copyButtons}>
            {rows.length === 0 ? <p>{t("servers.scriptDialogs.noTable")}</p> : <div className="script-table">
                <table>
                    <thead><tr>{headers.map((header, column) => <th key={column}>{header}</th>)}</tr></thead>
                    <tbody>{rows.map((row, index) => <tr key={index}>{headers.map((_, column) => <td key={column}>{row[column]}</td>)}</tr>)}</tbody>
                </table>
            </div>}
        </DialogFrame>
    </DialogProvider>;
};
