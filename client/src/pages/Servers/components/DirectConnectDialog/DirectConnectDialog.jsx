import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import CredentialFields from "@/common/components/CredentialFields";
import FormField from "@/common/components/FormField";
import SelectBox from "@/common/components/SelectBox";
import { IdentityContext, UserContext } from "@/common/contexts";
import { parseOrganizationId } from "@/common/utils/inventory.js";
import { getFieldConfig } from "@/pages/Servers/components/ServerDialog/utils/fieldConfig.js";

// the user's own identity with the same user name is the best guess, a key before a password
const preferredIdentity = (identities, username) => {
    const personal = identities.filter(identity => identity.scope === "personal");
    const sameName = personal.filter(identity => (identity.username || "").trim().toLowerCase() === username.trim().toLowerCase());
    const candidates = sameName.length ? sameName : personal;
    return candidates.find(identity => identity.type === "ssh") || candidates[0];
};

export const DirectConnectDialog = ({ open, onClose, onConnect, server }) => {
    const { t } = useTranslation();
    const { personalIdentities, organizationIdentities, getOrganizationIdentities, loadIdentities } = useContext(IdentityContext);
    const { user } = useContext(UserContext);
    const authTypes = getFieldConfig("server", server?.config?.protocol).authTypes || ["password", "ssh"];
    const text = (key, values) => t(`servers.directConnect.${key}`, values);

    const organizationId = parseOrganizationId(server?.organizationId);
    const saved = [...personalIdentities, ...(organizationId ? getOrganizationIdentities(organizationId) : organizationIdentities)]
        .filter(identity => authTypes.includes(identity.type));

    // null until the user picks something, so identities that load later can still be suggested
    const [source, setSource] = useState(null);
    const [identityId, setIdentityId] = useState(null);
    const [credentials, setCredentials] = useState({});
    const [error, setError] = useState("");

    const [target, setTarget] = useState(null);
    if (target?.open !== open || target.serverId !== server?.id) {
        setTarget({ open, serverId: server?.id });
        setSource(null);
        setIdentityId(null);
        setCredentials({ username: user?.username || "", authType: authTypes[0], password: "", sshKey: null, passphrase: "" });
        setError("");
    }

    useEffect(() => {
        if (open) loadIdentities();
    }, [open, loadIdentities]);

    const suggested = preferredIdentity(saved, user?.username || "");
    const usedSource = source ?? (suggested ? "saved" : "manual");
    const usedIdentityId = identityId ?? suggested?.id ?? null;
    const { username, authType, password, sshKey, passphrase } = credentials;

    const missing = () => {
        if (usedSource === "saved") return usedIdentityId ? null : "identity";
        if (!username.trim()) return "username";
        if (authType === "password") return password ? null : "password";
        return sshKey ? null : "sshKey";
    };

    const connect = () => {
        const problem = missing();
        if (problem) return setError(text(`missing.${problem}`));
        onConnect(usedSource === "saved" ? { identityId: usedIdentityId }
            : { directIdentity: { username, type: authType, ...(authType === "password" ? { password } : { sshKey, passphrase: passphrase || undefined }) } });
        onClose();
    };

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={text("title", { name: server?.name })} error={error} submitText={t("servers.contextMenu.connect")}
            onCancel={onClose} onSubmit={connect}>
            <FormField label={text("source")} htmlFor="direct-source">
                <SelectBox id="direct-source" options={["saved", "manual"].map(value => ({ value, label: text(`sources.${value}`) }))}
                    selected={usedSource} setSelected={value => { setSource(value); setError(""); }} />
            </FormField>
            {usedSource === "saved" && (saved.length > 0
                ? <FormField label={text("identity")} htmlFor="direct-identity">
                    <SelectBox id="direct-identity" selected={usedIdentityId} setSelected={setIdentityId} placeholder={text("chooseIdentity")}
                        options={saved.map(identity => ({ value: identity.id, label: `${identity.name} (${t(`servers.dialog.identities.scopes.${identity.scope}`)})` }))} />
                </FormField>
                : <p>{text("noIdentities")}</p>)}
            {usedSource === "manual" && <>
                <CredentialFields id="direct" value={credentials} onChange={changes => setCredentials(prev => ({ ...prev, ...changes }))} authTypes={authTypes} />
                <p>{text("notSaved")}</p>
            </>}
        </DialogFrame>
    </DialogProvider>;
};
