import "./styles.sass";
import { mdiClose } from "@mdi/js";
import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import { formatBytes } from "@/common/utils/formatUtils.js";

export const UploadStatusBar = ({ progress, onCancel }) => {
    const { t } = useTranslation();
    if (!progress) return null;

    const { filesDone, filesTotal, bytesSent, bytesTotal } = progress;
    const fraction = bytesTotal ? bytesSent / bytesTotal : filesDone / filesTotal;

    return (
        <>
            <div className="upload-status-bar" role="status">
                <span>{t("servers.fileManager.upload.progress", { done: filesDone, total: filesTotal, sent: formatBytes(bytesSent), size: formatBytes(bytesTotal) })}</span>
                <Button icon={mdiClose} onClick={onCancel} title={t("servers.fileManager.upload.cancel")} aria-label={t("servers.fileManager.upload.cancel")} />
            </div>
            <div className="upload-progress" style={{ width: `${Math.min(100, fraction * 100)}%` }} />
        </>
    );
};
