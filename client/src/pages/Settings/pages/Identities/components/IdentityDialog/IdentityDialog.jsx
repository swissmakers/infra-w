import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiLink } from "@mdi/js";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import CredentialFields from "@/common/components/CredentialFields";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import { patchRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { useToast, useVault } from "@/common/contexts";

const EMPTY = { name: "", username: "", authType: "password", password: "", sshKey: null, passphrase: "", passboltEntry: "" };
// "passbolt": the password stays in Passbolt and the identity only names the entry there
const authTypeOf = identity => (identity.source === "passbolt" ? "passbolt" : identity.type === "ssh" ? "ssh" : "password");

export const IdentityDialog = ({ open, onClose, identity, organizationId }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const passboltAvailable = Boolean(useVault().status?.passbolt?.url);
    const [form, setForm] = useState(EMPTY);
    const [initial, setInitial] = useState(EMPTY);
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const text = key => t(`settings.identities.dialog.${key}`);

    const [source, setSource] = useState({ open: false, identity: null });
    if (source.open !== open || source.identity !== identity) {
        setSource({ open, identity });
        setError("");
        const start = identity ? { ...EMPTY, name: identity.name || "", username: identity.username || "", authType: authTypeOf(identity), passboltEntry: identity.sourceRef || "" } : EMPTY;
        setForm(start);
        setInitial(start);
    }

    const { authType } = form;
    const change = changes => setForm(prev => ({ ...prev, ...changes }));
    // a stored secret only stays if the kind of sign-in does
    const stored = Boolean(identity) && authType === initial.authType;

    const missing = () => {
        if (!form.name.trim()) return "nameRequired";
        if (!form.username.trim()) return "usernameRequired";
        if (authType === "password" && !form.password && !stored) return "passwordRequired";
        if (authType === "ssh" && !form.sshKey && !stored) return "sshKeyRequired";
        if (authType === "passbolt" && !form.passboltEntry.trim()) return "passboltEntryRequired";
        return null;
    };

    const secrets = () => {
        if (authType === "passbolt") return { sourceRef: form.passboltEntry.trim(), ...(!identity && { type: "password", source: "passbolt" }) };
        if (authType === "password") return { type: authType, password: form.password || undefined };
        return { type: authType, sshKey: form.sshKey || undefined, passphrase: form.passphrase || undefined };
    };

    const save = async () => {
        const problem = missing();
        if (problem) return setError(text(`messages.${problem}`));

        setError("");
        setSaving(true);
        const payload = { name: form.name.trim(), username: form.username.trim(), ...secrets() };
        try {
            if (identity) await patchRequest(`identities/${identity.id}`, payload);
            else await putRequest("identities", { ...payload, ...(organizationId && { organizationId }) });
            sendToast("Success", text(`messages.${identity ? "updateSuccess" : "createSuccess"}`));
            onClose();
        } catch (requestError) {
            setError(requestError.message || text("messages.saveFailed"));
        } finally {
            setSaving(false);
        }
    };

    const authTypes = initial.authType === "passbolt" ? ["passbolt"] : ["password", "ssh", ...(!identity && passboltAvailable ? ["passbolt"] : [])];
    const add = t("settings.identities.createIdentity");

    return <DialogProvider open={open} onClose={onClose} isDirty={JSON.stringify(form) !== JSON.stringify(initial)}>
        <DialogFrame title={identity ? t("common.editName", { name: identity.name }) : add}
            error={error} submitText={identity ? t("common.actions.save") : add} busy={saving} onCancel={onClose} onSubmit={save}>
            <FormField label={t("common.labels.name")} htmlFor="identity-name">
                <IconInput id="identity-name" value={form.name} setValue={name => change({ name })} />
            </FormField>
            <CredentialFields id="identity" value={form} onChange={change} authTypes={authTypes} stored={stored}>
                {authType === "passbolt" && <FormField label={text("fields.passboltEntry")} htmlFor="identity-passbolt" hint={text("fields.passboltEntryHint")}>
                    <IconInput id="identity-passbolt" icon={mdiLink} value={form.passboltEntry} setValue={passboltEntry => change({ passboltEntry })} autoComplete="off" />
                </FormField>}
            </CredentialFields>
        </DialogFrame>
    </DialogProvider>;
};
