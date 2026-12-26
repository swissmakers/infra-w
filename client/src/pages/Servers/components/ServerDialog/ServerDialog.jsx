import { useContext, useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import LoadFailed from "@/common/components/LoadFailed";
import { getRequest, patchRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { PROTOCOLS, protocolPort } from "@/common/utils/protocols.js";
import { ServerContext, IdentityContext, useToast } from "@/common/contexts";
import { omit } from "@/common/utils/omit.js";
import { getFieldConfig, getPages } from "./utils/fieldConfig.js";
import { AdvancedPage } from "./pages/AdvancedPage.jsx";
import { ConnectionPage } from "./pages/ConnectionPage.jsx";
import { DisplayPage } from "./pages/DisplayPage.jsx";
import { IdentityPage } from "./pages/IdentityPage.jsx";
import { JumpHostPage } from "./pages/JumpHostPage.jsx";
import { PerformancePage } from "./pages/PerformancePage.jsx";
import "./styles.sass";

const newServer = (protocol) => ({ name: "", icon: PROTOCOLS[protocol].icon, type: "server", identities: [], config: { protocol, port: String(protocolPort(protocol)) } });

const identityPayload = ({ name, username, authType, organizationId, password, sshKey, passphrase }) => ({
    name, username: username || undefined, type: authType,
    ...(organizationId && { organizationId }),
    ...(authType === "password" ? { password: password || undefined } : { sshKey: sshKey || undefined, passphrase: passphrase || undefined }),
});

export const ServerDialog = ({ open, onClose, currentFolderId, currentOrganizationId, editServerId, initialProtocol }) => {
    const { t } = useTranslation();
    const { loadServers } = useContext(ServerContext);
    const { loadIdentities } = useContext(IdentityContext);
    const { sendToast } = useToast();
    // null while an existing server is loading
    const [server, setServer] = useState(null);
    const [initial, setInitial] = useState(null);
    // edits of linked identities by id, new ones under "new-…"
    const [identityUpdates, setIdentityUpdates] = useState({});
    const [page, setPage] = useState("connection");
    const [error, setError] = useState("");
    const [loadFailed, setLoadFailed] = useState(false);
    const [saving, setSaving] = useState(false);

    const start = (value) => { setServer(value); setInitial(value); };

    const [target, setTarget] = useState(null);
    if (!target || target.open !== open || target.editServerId !== editServerId || target.initialProtocol !== initialProtocol) {
        setTarget({ open, editServerId, initialProtocol });
        start(open && !editServerId ? newServer(initialProtocol || "ssh") : null);
        setIdentityUpdates({});
        setPage("connection");
        setError("");
        setLoadFailed(false);
    }

    const load = (isCurrent) => getRequest(`entries/${editServerId}`).then((loaded) => {
        if (!isCurrent()) return;
        setLoadFailed(false);
        start({ name: loaded.name, icon: loaded.icon || null, type: loaded.type || "server", identities: loaded.identities || [], config: loaded.config || {} });
    }).catch(() => isCurrent() && setLoadFailed(true));
    const loadOnOpen = useEffectEvent(load);

    useEffect(() => {
        if (!open || !editServerId) return;
        let current = true;
        loadOnOpen(() => current);
        return () => { current = false; };
    }, [open, editServerId]);

    const update = (changes) => { setError(""); setServer(prev => ({ ...prev, ...changes })); };
    const setConfig = (changes) => { setError(""); setServer(prev => ({ ...prev, config: { ...prev.config, ...changes } })); };

    const changeProtocol = (protocol) => setServer(prev => ({
        ...prev,
        icon: prev.icon === PROTOCOLS[prev.config.protocol].icon ? PROTOCOLS[protocol].icon : prev.icon,
        // a port the user chose stays
        config: { ...prev.config, protocol, port: prev.config.port === String(protocolPort(prev.config.protocol)) ? String(protocolPort(protocol)) : prev.config.port },
    }));

    const fields = getFieldConfig(server?.type, server?.config.protocol);
    const shownPages = server ? getPages(fields) : ["connection"];
    const counts = { identities: (server?.identities.length || 0) + Object.keys(identityUpdates).filter(id => id.startsWith("new-")).length,
        jumpHosts: server?.config.jumpHosts?.length };
    const pages = shownPages.map(key => ({ key, label: t(`servers.dialog.pages.${key}`), count: counts[key] }));

    const missingField = () => {
        const { name, config } = server;
        if (!name.trim()) return "name";
        if (fields.address && !config.ip) return "address";
        if (fields.address && !config.port) return "port";
        if (fields.vmid && !config.vmid) return "vmid";
        return null;
    };

    const saveIdentities = async () => {
        let { identities } = server;
        for (const [id, identity] of Object.entries(identityUpdates)) {
            if (id.startsWith("new-")) identities = [...identities, (await putRequest("identities", identityPayload(identity))).id];
            else await patchRequest(`identities/${id}`, identityPayload(identity));
            // if a later step fails, saving again must not create this one twice
            setServer(prev => ({ ...prev, identities }));
            setIdentityUpdates(prev => omit(prev, id));
        }
        return identities;
    };

    const buildConfig = () => {
        const config = omit(server.config, "monitoringEnabled");
        if (!fields.address) ["ip", "port", "protocol"].forEach(key => delete config[key]);
        if (!fields.keyboardLayout) delete config.keyboardLayout;
        return config;
    };

    const save = async () => {
        const missing = missingField();
        if (missing) {
            setPage("connection");
            return setError(t(`servers.dialog.missing.${missing}`));
        }

        setSaving(true);
        setError("");
        try {
            const values = { name: server.name.trim(), icon: server.icon, config: buildConfig(), identities: await saveIdentities() };
            if (editServerId) await patchRequest(`entries/${editServerId}`, values);
            else await putRequest("entries", { ...values, folderId: currentFolderId, organizationId: currentOrganizationId, type: "server" });
            loadIdentities();
            loadServers();
            sendToast("Success", t(editServerId ? "servers.dialog.saved" : "servers.dialog.added", { name: values.name }));
            onClose();
        } catch (requestError) {
            setError(requestError.message || t("servers.dialog.saveFailed"));
        } finally {
            setSaving(false);
        }
    };

    const isDirty = JSON.stringify(server) !== JSON.stringify(initial) || Object.keys(identityUpdates).length > 0;
    const pageProps = { config: server?.config, setConfig, fields };

    return <DialogProvider open={open} onClose={onClose} isDirty={isDirty}>
        <DialogFrame title={editServerId ? t("common.editName", { name: initial?.name ?? "" }) : t("workspace.addServer")}
            pages={pages} page={page} onPage={setPage} error={error} submitText={t(editServerId ? "common.actions.save" : "workspace.addServer")}
            busy={saving} disabled={!server} onCancel={onClose} onSubmit={save}>
            {loadFailed && <LoadFailed text={t("servers.dialog.loadFailed")} onRetry={() => load(() => true)} />}
            {server && <>
                {page === "connection" && <ConnectionPage {...pageProps} server={server} update={update} isNew={!editServerId} onProtocolChange={changeProtocol} />}
                {page === "identities" && <IdentityPage serverIdentities={server.identities} identityUpdates={identityUpdates} setIdentityUpdates={setIdentityUpdates}
                    setIdentities={identities => update({ identities })} currentOrganizationId={currentOrganizationId} allowedAuthTypes={fields.authTypes} serverName={server.name} />}
                {page === "jumpHosts" && <JumpHostPage {...pageProps} editServerId={editServerId} />}
                {page === "display" && <DisplayPage {...pageProps} />}
                {page === "performance" && <PerformancePage {...pageProps} />}
                {page === "advanced" && <AdvancedPage {...pageProps} />}
            </>}
        </DialogFrame>
    </DialogProvider>;
};
