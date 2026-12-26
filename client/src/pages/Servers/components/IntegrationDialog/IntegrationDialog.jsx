import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame, DialogRow } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import LoadFailed from "@/common/components/LoadFailed";
import { missingFields } from "@/common/utils/missingFields.js";
import { getRequest, patchRequest, postRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { ServerContext, useToast } from "@/common/contexts";
import { NetboxConnectionPage, NetboxFilterPage, NetboxProtocolPage } from "./pages/NetboxPages.jsx";
import { SyncPage } from "./pages/SyncPage.jsx";
import { emptyForm, toForm, toPayload } from "./utils/integrationForm.js";
import "./styles.sass";

const NAMES = { proxmox: "Proxmox", netbox: "NetBox" };
const ProxmoxConnectionPage = ({ form, set, text }) => {
    const { t } = useTranslation();
    const field = (key, label, props) => <DialogRow label={label} htmlFor={`integration-${key}`}>
        <IconInput id={`integration-${key}`} value={form[key]} setValue={value => set({ [key]: value })} autoComplete="off" {...props} />
    </DialogRow>;
    return <>
        {field("name", t("common.labels.name"))}
        <DialogRow label={text("address")} htmlFor="integration-ip">
            <IconInput id="integration-ip" value={form.ip} setValue={ip => set({ ip: ip.trim() })} autoComplete="off" placeholder="pve.example.com" />
            <div className="short"><IconInput inputMode="numeric" aria-label={t("common.labels.port")} value={form.port} setValue={port => set({ port: port.trim() })} /></div>
        </DialogRow>
        {field("username", t("common.labels.username"), { placeholder: "root@pam" })}
        {field("password", t("common.labels.password"), { type: "password", autoComplete: "new-password" })}
    </>;
};

export const IntegrationDialog = ({ open, onClose, currentFolderId, currentOrganizationId, editServerId, type: initialType = "proxmox" }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const { loadServers } = useContext(ServerContext);
    const [type, setType] = useState(initialType);
    // null while an existing integration is loading
    const [form, setForm] = useState(null);
    const [initial, setInitial] = useState(null);
    const [page, setPage] = useState("connection");
    const [error, setError] = useState("");
    const [loadFailed, setLoadFailed] = useState(false);
    const [busy, setBusy] = useState(null);
    const text = (key, values) => t(`servers.integrationDialog.${key}`, values);

    const start = (value) => { setForm(value); setInitial(value); };

    const [target, setTarget] = useState(null);
    if (!target || target.editServerId !== editServerId || target.open !== open || target.initialType !== initialType) {
        setTarget({ editServerId, open, initialType });
        setType(initialType);
        start(open && !editServerId ? emptyForm : null);
        setPage("connection");
        setError("");
        setLoadFailed(false);
    }

    const load = useCallback(isCurrent => getRequest(`integrations/${editServerId}`).then((integration) => {
        if (!isCurrent()) return;
        setType(integration.type || "proxmox");
        setLoadFailed(false);
        start(toForm(integration));
    }).catch(() => isCurrent() && setLoadFailed(true)), [editServerId]);

    useEffect(() => {
        if (!editServerId || !open) return;
        let current = true;
        load(() => current);
        return () => { current = false; };
    }, [editServerId, open, load]);

    const set = (changes) => { setError(""); setForm(prev => ({ ...prev, ...changes })); };
    const isDirty = JSON.stringify(form) !== JSON.stringify(initial);

    const save = async () => {
        const label = key => t(`common.labels.${key}`);
        const names = missingFields([[label("name"), form.name], ...(type === "netbox" ? [[text("address"), form.apiUrl], [text("apiToken"), form.apiToken]]
            : [[text("address"), form.ip], [label("port"), form.port], [label("username"), form.username], [label("password"), form.password]])]);
        if (names) return setError(t("common.missing", { names }));
        setBusy("save");
        setError("");
        const { name } = form;
        try {
            const payload = { ...toPayload(type, form), folderId: currentFolderId, organizationId: currentOrganizationId };
            const { sync } = editServerId ? await patchRequest(`integrations/${editServerId}`, payload) : await putRequest("integrations", payload);
            // the integration is saved even if its first sync fails
            if (sync?.success === false) sendToast("Warning", text("savedWithoutSync", { name, message: sync.message }));
            else sendToast("Success", text(editServerId ? "saved" : "added", { name }));
            loadServers();
            onClose();
        } catch (requestError) {
            setError(requestError.message || text("saveFailed"));
        } finally {
            setBusy(null);
        }
    };

    const testConnection = () => {
        setBusy("test");
        setError("");
        postRequest(`integrations/${editServerId}/test`, {}).then(response => sendToast("Success", response?.message || text("connectionWorks")))
            .catch(requestError => setError(requestError.message || text("connectionFailed"))).finally(() => setBusy(null));
    };

    const pages = [
        "connection",
        ...(type === "netbox" ? ["filter", "protocols"] : []),
        ...(editServerId ? ["sync"] : []),
    ].map(key => ({ key, label: text(`pages.${key}`), count: key === "protocols" ? form?.rules.length : undefined }));
    const add = t("common.addName", { name: NAMES[type] });
    const pageProps = { form, set, text };

    return <DialogProvider open={open} onClose={onClose} isDirty={isDirty}>
        <DialogFrame title={editServerId ? t("common.editName", { name: initial?.name ?? "" }) : add} size="wide"
            pages={pages.length > 1 ? pages : undefined} page={page} onPage={setPage} error={error}
            extra={editServerId && <Button type="secondary" text={t("common.actions.testConnection")} title={isDirty ? t("common.saveFirst") : undefined}
                onClick={testConnection} busy={busy === "test"} disabled={isDirty || !form || Boolean(busy)} />}
            submitText={editServerId ? t("common.actions.save") : add} busy={busy === "save"} disabled={!form} onCancel={onClose} onSubmit={save}>
            {loadFailed && <LoadFailed text={text("loadFailed")} onRetry={() => load(() => true)} />}
            {form && <div>
                {page === "connection" && (type === "netbox" ? <NetboxConnectionPage {...pageProps} /> : <ProxmoxConnectionPage {...pageProps} />)}
                {page === "filter" && <NetboxFilterPage {...pageProps} />}
                {page === "protocols" && <NetboxProtocolPage {...pageProps} />}
                {page === "sync" && <SyncPage integrationId={editServerId} canPreview={type === "netbox"} isDirty={isDirty} text={text} />}
            </div>}
        </DialogFrame>
    </DialogProvider>;
};
