import { useTranslation } from "react-i18next";
import { mdiContentCopy } from "@mdi/js";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import { useCopyToClipboard } from "@/common/hooks/useCopyToClipboard.js";

const toPairs = data => data.flatMap((key, index) => index % 2 === 0 && key && data[index + 1] ? [{ key, value: data[index + 1] }] : []);

// script output must not produce javascript: or other non-web links
const isWebUrl = (text) => {
    try {
        return ["http:", "https:"].includes(new URL(text).protocol);
    } catch {
        return false;
    }
};

export const SummaryDialog = ({ open, onClose, summaryData }) => {
    const { t } = useTranslation();
    const copyToClipboard = useCopyToClipboard();
    if (!summaryData) return null;

    const pairs = toPairs(summaryData.data || []);
    const copyAll = () => copyToClipboard(`${summaryData.title}\n\n${pairs.map(({ key, value }) => `${key}: ${value}`).join("\n")}`);

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={summaryData.title} onCancel={onClose}
            extra={pairs.length > 0 && <Button type="secondary" text={t("servers.scriptDialogs.copyAll")} onClick={copyAll} />}>
            {pairs.length === 0 ? <p>{t("servers.scriptDialogs.noSummary")}</p> : <dl className="value-list">
                {pairs.map(({ key, value }, index) => {
                    const copyLabel = t("servers.scriptDialogs.copyValue", { name: key });
                    return <div key={index}>
                        <dt>{key}</dt>
                        <dd>{isWebUrl(value) ? <a href={value} target="_blank" rel="noopener noreferrer">{value}</a> : value}</dd>
                        <Button icon={mdiContentCopy} title={copyLabel} aria-label={copyLabel} onClick={() => copyToClipboard(value)} />
                    </div>;
                })}
            </dl>}
        </DialogFrame>
    </DialogProvider>;
};
