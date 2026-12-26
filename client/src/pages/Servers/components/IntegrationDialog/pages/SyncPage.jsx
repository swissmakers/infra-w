import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import { getRequest, postRequest } from "@/common/utils/RequestUtil.js";
import { formatDate } from "@/common/utils/formatUtils.js";
import { serverText } from "@/common/utils/serverMessages.js";
import { ServerContext, useToast } from "@/common/contexts";

const PREVIEW_NAMES = 30;
const STATUS_CLASSES = { held: " held", failed: " failed" };

// the last sync, a preview of the next one and the removals that wait for a review
export const SyncPage = ({ integrationId, canPreview, isDirty, text }) => {
    const { t } = useTranslation();
    const { loadServers } = useContext(ServerContext);
    const { sendToast, showError } = useToast();
    const [status, setStatus] = useState(null);
    const [preview, setPreview] = useState(null);
    const [busy, setBusy] = useState(null);
    const [confirmRemovals, setConfirmRemovals] = useState(false);

    const loadStatus = useCallback(() => getRequest(`integrations/${integrationId}/sync-status`).then(setStatus).catch(() => setStatus(null)), [integrationId]);
    useEffect(() => { loadStatus(); }, [loadStatus]);

    const run = async (action, request) => {
        setBusy(action);
        try {
            await request();
        } catch (error) {
            showError(error, text("syncFailed"));
        } finally {
            setBusy(null);
            loadStatus();
        }
    };

    const showPreview = () => run("preview", async () => setPreview(await postRequest(`integrations/${integrationId}/preview`, {})));
    const sync = (allowRemovals = false) => run("sync", async () => {
        const response = await postRequest(`integrations/${integrationId}/sync`, allowRemovals ? { allowRemovals } : {});
        setPreview(null);
        sendToast(response?.held ? "Warning" : "Success", serverText(t, response?.message) || text("syncDone"));
        loadServers();
    });

    const names = (list) => `${list.slice(0, PREVIEW_NAMES).join(", ")}${list.length > PREVIEW_NAMES ? ` ${text("more", { count: list.length - PREVIEW_NAMES })}` : ""}`;
    const kind = !status?.lastSyncAt || status.lastSyncStatus === "ok" ? "" : STATUS_CLASSES[status.lastSyncStatus] || STATUS_CLASSES.failed;
    const buttonProps = { disabled: isDirty || Boolean(busy), title: isDirty ? t("common.saveFirst") : undefined };

    return <div className="integration-sync">
        {status && <div className={`integration-sync-status${kind}`} role="status">
            <strong>{status.lastSyncAt ? text("lastSync", { date: formatDate(status.lastSyncAt) }) : text("neverSynced")}</strong>
            {status.lastSyncMessage && <span>{serverText(t, status.lastSyncMessage)}</span>}
        </div>}
        <div className="integration-sync-actions">
            {canPreview && <Button type="secondary" text={text("preview")} busy={busy === "preview"} onClick={showPreview} {...buttonProps} />}
            <Button type="secondary" text={text("syncNow")} busy={busy === "sync"} onClick={() => sync()} {...buttonProps} />
        </div>
        {preview && <div className="integration-preview" role="region" aria-label={text("preview")}>
            <strong>{text("previewSummary", { create: preview.create.length, update: preview.update.length, remove: preview.remove.length })}</strong>
            {preview.create.length > 0 && <p>{text("previewCreate")}: {names(preview.create)}</p>}
            {preview.remove.length > 0 && <p>{text("previewRemove")}: {names(preview.remove)}</p>}
            {preview.removalsNeedReview && <p className="integration-preview-warning">{text("removalsHeld")}</p>}
            {preview.remove.length > 0 && <Button type="secondary" text={text("applyRemovals", { count: preview.remove.length })} onClick={() => setConfirmRemovals(true)} {...buttonProps} />}
        </div>}
        <ActionConfirmDialog open={confirmRemovals} setOpen={setConfirmRemovals} onConfirm={() => sync(true)} danger
            title={text("applyRemovalsTitle", { count: preview?.remove.length })} text={text("applyRemovalsConfirm")} action={text("applyRemovals", { count: preview?.remove.length })} />
    </div>;
};
