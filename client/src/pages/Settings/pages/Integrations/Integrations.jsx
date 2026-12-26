import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiCloudSyncOutline, mdiConnection, mdiDeleteOutline, mdiLanConnect, mdiPencilOutline, mdiPlus } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import RowMenu from "@/common/components/RowMenu";
import IntegrationDialog from "@/pages/Servers/components/IntegrationDialog";
import { SettingsSection, SettingsListItem } from "@/pages/Settings/components/SettingsLayout.jsx";
import { deleteRequest, getRequest, postRequest } from "@/common/utils/RequestUtil.js";
import { formatDate } from "@/common/utils/formatUtils.js";
import { serverText } from "@/common/utils/serverMessages.js";
import { useToast } from "@/common/contexts";

const STATUS_CLASSES = { online: "positive", offline: "error" };
const TYPE_NAMES = { netbox: "NetBox", proxmox: "Proxmox" };
export const Integrations = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const [integrations, setIntegrations] = useState(null);
    const [failed, setFailed] = useState(false);
    // id of the integration that is being tested, synced or deleted
    const [busy, setBusy] = useState(null);
    const [dialog, setDialog] = useState({ open: false, type: "proxmox", id: null });
    const [pendingDelete, setPendingDelete] = useState(null);
    const text = (key, values) => t(`settings.integrations.${key}`, values);

    const load = useCallback(() => getRequest("integrations/list").then((loaded) => {
        setIntegrations(Array.isArray(loaded) ? loaded : []);
        setFailed(false);
    }).catch(() => setFailed(true)), []);

    useEffect(() => { load(); }, [load]);

    const closeDialog = () => {
        setDialog(prev => ({ ...prev, open: false, id: null }));
        load();
    };

    const run = (integration, action) => {
        setBusy(integration.id);
        postRequest(`integrations/${integration.id}/${action}`, {}).then((response) => {
            sendToast("Success", serverText(t, response?.message) || text(`${action}Done`, { name: integration.name }));
            return load();
        }).catch(error => showError(error, text(`${action}Failed`, { name: integration.name }))).finally(() => setBusy(null));
    };

    const deleteIntegration = () => {
        const { id, name } = pendingDelete;
        setBusy(id);
        deleteRequest(`integrations/${id}`).then(() => {
            sendToast("Success", text("deleted", { name }));
            return load();
        }).catch(error => showError(error, text("deleteFailed", { name }))).finally(() => setBusy(null));
    };

    const renderIntegration = (integration) => {
        const status = integration.status || "unknown";
        return <SettingsListItem key={integration.id} icon={integration.type === "netbox" ? mdiLanConnect : mdiCloudSyncOutline} title={integration.name}
            badge={<span className={`settings-status ${STATUS_CLASSES[status] || ""}`}>{t(`workspace.status.${status}`, { defaultValue: status })}</span>}
            meta={[
                `${TYPE_NAMES[integration.type] || TYPE_NAMES.proxmox} · ${integration.lastSyncAt ? text("lastSync", { date: formatDate(integration.lastSyncAt) }) : text("neverSynced")}`,
                serverText(t, integration.lastSyncMessage),
            ]}
            actions={<>
                <Button type="secondary" text={text("syncNow")} onClick={() => run(integration, "sync")} disabled={busy === integration.id} />
                <RowMenu name={integration.name} items={[
                    { label: t("common.actions.testConnection"), icon: mdiConnection, disabled: busy === integration.id, onClick: () => run(integration, "test") },
                    { label: t("common.actions.edit"), icon: mdiPencilOutline, onClick: () => setDialog({ open: true, type: integration.type || "proxmox", id: integration.id }) },
                    { label: t("common.actions.delete"), icon: mdiDeleteOutline, danger: true, disabled: busy === integration.id, onClick: () => setPendingDelete(integration) },
                ]} />
            </>} />;
    };

    return <>
        <SettingsSection actions={["proxmox", "netbox"].map(type => <Button key={type} type="secondary" icon={mdiPlus}
            text={t("common.addName", { name: TYPE_NAMES[type] })} onClick={() => setDialog({ open: true, type, id: null })} />)}>
            {failed ? <LoadFailed text={text("loadFailed")} onRetry={load} />
                : integrations === null ? <p className="settings-empty" role="status">{t("common.loading")}</p>
                    : integrations.length === 0 ? <ListEmpty title={text("empty")} text={text("emptyHint")} />
                        : integrations.map(renderIntegration)}
        </SettingsSection>

        <IntegrationDialog open={dialog.open} onClose={closeDialog} currentFolderId={null} currentOrganizationId={null} editServerId={dialog.id} type={dialog.type} />

        <ActionConfirmDialog open={pendingDelete !== null} setOpen={open => !open && setPendingDelete(null)} onConfirm={deleteIntegration} danger
            title={t("common.deleteName", { name: pendingDelete?.name })} action={text("delete")}
            text={text(pendingDelete?.type === "netbox" ? "deleteNetboxConfirm" : "deleteProxmoxConfirm")} />
    </>;
};
