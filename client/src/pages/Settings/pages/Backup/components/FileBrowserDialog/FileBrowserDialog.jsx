import { useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import LoadFailed from "@/common/components/LoadFailed";
import RowMenu from "@/common/components/RowMenu";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Icon from "@mdi/react";
import { mdiDeleteOutline, mdiFileDocumentOutline, mdiVideoOutline } from "@mdi/js";
import { getRequest, deleteRequest, downloadFile } from "@/common/utils/RequestUtil.js";
import { formatBytes, formatDate } from "@/common/utils/formatUtils.js";
import "./styles.sass";
import { useToast } from "@/common/contexts";

export const FileBrowserDialog = ({ open, onClose, type, onFilesChanged }) => {
    const { t } = useTranslation();
    const { showError } = useToast();
    const [files, setFiles] = useState(null);
    const [failed, setFailed] = useState(false);
    const [hasChanges, setHasChanges] = useState(false);
    const [pendingDelete, setPendingDelete] = useState(null);

    const [listing, setListing] = useState({ open: false, type: null });
    if (listing.open !== open || listing.type !== type) {
        setListing({ open, type });
        setHasChanges(false);
        setFailed(false);
        setFiles(null);
    }

    const loadFiles = useCallback(() => getRequest(`backup/files/${type}`).then(loaded => { setFiles(loaded); setFailed(false); })
        .catch(() => setFailed(true)), [type]);

    useEffect(() => {
        if (open) loadFiles();
    }, [open, loadFiles]);

    const deleteFile = (name) => deleteRequest(`backup/files/${type}/${encodeURIComponent(name)}`).then(() => {
        setFiles(prev => prev.filter(file => file.name !== name));
        setHasChanges(true);
    }).catch(error => showError(error, t("settings.backup.errors.deleteFileFailed")));

    const handleClose = () => {
        if (hasChanges) onFilesChanged?.();
        onClose();
    };

    return (
        <DialogProvider open={open} onClose={handleClose}>
            <DialogFrame size="wide" title={t(`settings.backup.storage.${type}`)} onCancel={handleClose}>
                {failed ? <LoadFailed text={t("settings.backup.errors.loadFilesFailed")} onRetry={loadFiles} />
                    : !files ? <p role="status">{t("common.loading")}</p>
                        : files.length === 0 ? <p>{t("settings.backup.noFiles")}</p>
                            : <div className="backup-files">
                                {files.map(file => <div key={file.name} className="backup-file">
                                    <Icon path={type === "recordings" ? mdiVideoOutline : mdiFileDocumentOutline} size={0.75} />
                                    <div>
                                        <strong>{file.name}</strong>
                                        <span>{formatBytes(file.size)} · {formatDate(file.modified)}</span>
                                    </div>
                                    <Button type="secondary" text={t("common.actions.download")}
                                        onClick={() => downloadFile(`backup/export/${type}/${encodeURIComponent(file.name)}`)} />
                                    <RowMenu name={file.name} items={[{ label: t("common.actions.delete"), icon: mdiDeleteOutline, danger: true,
                                        onClick: () => setPendingDelete(file.name) }]} />
                                </div>)}
                            </div>}
            </DialogFrame>
            <ActionConfirmDialog open={pendingDelete !== null} setOpen={isOpen => !isOpen && setPendingDelete(null)} danger
                onConfirm={() => deleteFile(pendingDelete)} title={t("common.deleteName", { name: pendingDelete })}
                text={t("common.cannotBeUndone")} action={t("settings.backup.deleteFile")} />
        </DialogProvider>
    );
};
