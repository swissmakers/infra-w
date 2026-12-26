import "./styles.sass";
import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import Icon from "@mdi/react";
import { mdiChevronRight, mdiCloudOutline, mdiDeleteOutline, mdiDownload, mdiFolderOpenOutline, mdiHarddisk, mdiLanConnect, mdiPencilOutline, mdiPlus } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import Checkbox from "@/common/components/Checkbox";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import RowMenu from "@/common/components/RowMenu";
import SaveBar from "@/common/components/SaveBar";
import SelectBox from "@/common/components/SelectBox";
import { useSettingsForm } from "@/common/hooks/useSettingsForm.js";
import { getRequest, postRequest, deleteRequest, downloadFile } from "@/common/utils/RequestUtil.js";
import { formatBytes, formatDate } from "@/common/utils/formatUtils.js";
import { SettingsSection, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { useToast } from "@/common/contexts";
import BackupTargetDialog from "./components/BackupTargetDialog";
import FileBrowserDialog from "./components/FileBrowserDialog";

const PROVIDER_ICONS = { local: mdiHarddisk, smb: mdiLanConnect, webdav: mdiCloudOutline };
const SCHEDULES = [[0, "off"], [1, "hourly"], [6, "every6h"], [12, "every12h"], [24, "daily"], [168, "weekly"]];
const RETENTION = [1, 3, 5, 10, 20, 50];
const INCLUDES = [["includeDatabase", "database"], ["includeRecordings", "recordings"], ["includeLogs", "logs"]];
export const Backup = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const text = (key, values) => t(`settings.backup.${key}`, values);
    const form = useSettingsForm("backup/settings", {
        fields: ["scheduleInterval", "retention", ...INCLUDES.map(([field]) => field)], saved: text("saved"), saveFailed: text("errors.saveFailed"),
    });
    const [storage, setStorage] = useState(null);
    const [storageFailed, setStorageFailed] = useState(false);
    const [targetDialog, setTargetDialog] = useState({ open: false, provider: null });
    const [expandedId, setExpandedId] = useState(null);
    // archives of each opened location, null when they could not be read
    const [archives, setArchives] = useState({});
    const [running, setRunning] = useState({});
    const [fileBrowser, setFileBrowser] = useState({ open: false, type: "recordings" });
    const [pendingDelete, setPendingDelete] = useState(null);
    const [pendingRestore, setPendingRestore] = useState(null);

    const loadStorage = useCallback(() => getRequest("backup/storage").then(loaded => { setStorage(loaded); setStorageFailed(false); }).catch(() => setStorageFailed(true)), []);
    useEffect(() => { loadStorage(); }, [loadStorage]);

    if (form.failed) return <LoadFailed text={text("errors.loadFailed")} onRetry={form.load} />;
    if (!form.values) return <p className="settings-empty" role="status">{t("common.loading")}</p>;

    const { providers } = form.stored;

    const loadArchives = provider => getRequest(`backup/providers/${provider.id}/backups`)
        .then(loaded => setArchives(prev => ({ ...prev, [provider.id]: loaded })))
        .catch(() => setArchives(prev => ({ ...prev, [provider.id]: null })));

    const toggleProvider = (provider) => {
        setExpandedId(expandedId === provider.id ? null : provider.id);
        if (expandedId !== provider.id && !archives[provider.id]) loadArchives(provider);
    };

    const backUp = (provider) => {
        setRunning(prev => ({ ...prev, [provider.id]: true }));
        postRequest(`backup/providers/${provider.id}/backups`).then(() => {
            sendToast("Success", text("backupCreated", { name: provider.name }));
            return loadArchives(provider);
        }).catch(error => showError(error, text("errors.backupFailed"))).finally(() => setRunning(prev => ({ ...prev, [provider.id]: false })));
    };

    const deleteProvider = () => deleteRequest(`backup/providers/${pendingDelete.id}`).then(() => {
        sendToast("Success", text("providerDeleted", { name: pendingDelete.name }));
        setExpandedId(null);
        return form.load();
    }).catch(error => showError(error, text("errors.deleteFailed")));

    const restore = () => postRequest(`backup/providers/${pendingRestore.provider.id}/backups/${encodeURIComponent(pendingRestore.archive.name)}/restore`)
        .then(() => sendToast("Success", text("restoreStarted"))).catch(error => showError(error, text("errors.restoreFailed")));

    const storageRow = (key, action, icon, onClick) => <tr key={key}>
        <th scope="row">{text(`storage.${key}`)}</th>
        <td>{formatBytes(storage[key])}</td>
        <td><Button icon={icon} title={text(`storage.${action}`, { name: text(`storage.${key}`) })} aria-label={text(`storage.${action}`, { name: text(`storage.${key}`) })} onClick={onClick} /></td>
    </tr>;

    const renderArchives = (provider) => {
        const list = archives[provider.id];
        if (list === null) return <LoadFailed text={text("errors.loadBackupsFailed")} onRetry={() => loadArchives(provider)} />;
        if (!list) return <p className="settings-empty" role="status">{t("common.loading")}</p>;
        if (!list.length) return <p className="settings-empty">{text("noBackups")}</p>;
        return <ul>{list.map(archive => <li key={archive.name}>
            <div>
                <strong>{formatDate(archive.created)}</strong>
                <span>{archive.name} · {formatBytes(archive.size)}</span>
            </div>
            <Button type="secondary" text={t("common.actions.restore")} onClick={() => setPendingRestore({ provider, archive })} />
        </li>)}</ul>;
    };

    return <>
        <SettingsSection title={text("storage.title")}>
            {storageFailed ? <LoadFailed text={text("errors.loadStorageFailed")} onRetry={loadStorage} />
                : storage && <table className="backup-usage">
                    <tbody>
                        {storageRow("database", "download", mdiDownload, () => downloadFile("backup/export/database"))}
                        {["recordings", "logs"].map(type => storageRow(type, "browse", mdiFolderOpenOutline, () => setFileBrowser({ open: true, type })))}
                    </tbody>
                    <tfoot>
                        <tr>
                            <th scope="row">{text("storage.total")}</th>
                            <td>{formatBytes(storage.database + storage.recordings + storage.logs)}</td>
                            <td />
                        </tr>
                    </tfoot>
                </table>}
        </SettingsSection>

        <SettingsSection title={text("schedule.title")}>
            <SettingsRow title={text("schedule.interval")} htmlFor="backup-schedule">
                <SelectBox id="backup-schedule" options={SCHEDULES.map(([value, key]) => ({ value, label: text(`schedule.${key}`) }))}
                    selected={form.values.scheduleInterval} setSelected={value => form.set("scheduleInterval", value)} />
            </SettingsRow>
            <SettingsRow title={text("retention.title")} description={text("retention.description")} htmlFor="backup-retention">
                <SelectBox id="backup-retention" options={RETENTION.map(count => ({ value: count, label: text("retention.backups", { count }) }))}
                    selected={form.values.retention} setSelected={value => form.set("retention", value)} />
            </SettingsRow>
            <SettingsRow title={text("includes")}>
                <div className="backup-includes" role="group" aria-label={text("includes")}>
                    {INCLUDES.map(([field, key]) => <Checkbox key={field} id={`backup-${field}`} label={text(`storage.${key}`)}
                        checked={form.values[field]} onChange={checked => form.set(field, checked)} />)}
                </div>
            </SettingsRow>
            <SaveBar form={form} />
        </SettingsSection>

        <SettingsSection title={text("providers")}
            actions={<Button type="secondary" text={text("addProvider")} icon={mdiPlus} onClick={() => setTargetDialog({ open: true, provider: null })} />}>
            {providers.length === 0 ? <ListEmpty title={text("noProviders")} text={text("noProvidersHint")} />
                : <ul className="backup-providers">{providers.map(provider => {
                    const expanded = expandedId === provider.id;
                    const location = provider.path || provider.share || provider.url;
                    return <li key={provider.id}>
                        <div className="backup-provider">
                            <button type="button" className="backup-provider-toggle" aria-expanded={expanded} onClick={() => toggleProvider(provider)}>
                                <Icon path={mdiChevronRight} className="backup-chevron" />
                                <Icon path={PROVIDER_ICONS[provider.type] || mdiHarddisk} />
                                <span>
                                    <strong>{provider.name}</strong>
                                    <span>{text(`providerTypes.${provider.type}`)}{location && ` · ${location}`}</span>
                                </span>
                            </button>
                            <Button type="secondary" text={text("backUpNow")} busy={running[provider.id]} onClick={() => backUp(provider)} />
                            <RowMenu name={provider.name} items={[
                                { label: t("common.actions.edit"), icon: mdiPencilOutline, onClick: () => setTargetDialog({ open: true, provider }) },
                                { label: t("common.actions.delete"), icon: mdiDeleteOutline, danger: true, onClick: () => setPendingDelete(provider) },
                            ]} />
                        </div>
                        {expanded && <div className="backup-archives" role="region" aria-label={text("backupList", { name: provider.name })}>{renderArchives(provider)}</div>}
                    </li>;
                })}</ul>}
        </SettingsSection>

        <BackupTargetDialog open={targetDialog.open} provider={targetDialog.provider} onClose={() => setTargetDialog(prev => ({ ...prev, open: false }))}
            onSaved={() => { setTargetDialog(prev => ({ ...prev, open: false })); form.load(); }} />
        <FileBrowserDialog open={fileBrowser.open} type={fileBrowser.type} onClose={() => setFileBrowser(prev => ({ ...prev, open: false }))} onFilesChanged={loadStorage} />
        <ActionConfirmDialog open={pendingDelete !== null} setOpen={open => !open && setPendingDelete(null)} onConfirm={deleteProvider} danger
            title={t("common.deleteName", { name: pendingDelete?.name })} text={text("deleteProviderConfirm")} action={text("deleteProvider")} />
        <ActionConfirmDialog open={pendingRestore !== null} setOpen={open => !open && setPendingRestore(null)} onConfirm={restore} danger
            title={text("restoreTitle", { date: pendingRestore && formatDate(pendingRestore.archive.created) })} text={text("restoreConfirm")} action={text("restoreAction")} />
    </>;
};
