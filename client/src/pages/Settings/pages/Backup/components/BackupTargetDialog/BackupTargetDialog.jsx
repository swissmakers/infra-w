import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import { postRequest, patchRequest } from "@/common/utils/RequestUtil.js";
import { mdiHarddisk, mdiLanConnect, mdiCloud } from "@mdi/js";
import { useToast } from "@/common/contexts";

// the stored password is never sent back, an empty field keeps it
const toForm = (provider) => ({
    type: provider?.type || "local", name: provider?.name || "", path: provider?.path || "", url: provider?.url || "",
    folder: provider?.folder || "", username: provider?.username || "", password: "", share: provider?.share || "", domain: provider?.domain || "",
});

const TYPE_FIELDS = {
    local: [["path", "localPath"]],
    smb: [["share", "smbShare"], ["folder", "folder"], ["username", "username"], ["password", "password"], ["domain", "smbDomain"]],
    webdav: [["url", "webdavUrl"], ["folder", "folder"], ["username", "username"], ["password", "password"]],
};

const EXAMPLES = { localPath: "/srv/backups", smbShare: "\\\\server\\share", folder: "infra-w", smbDomain: "WORKGROUP",
    webdavUrl: "https://cloud.example.com/remote.php/dav/files/user" };

export const BackupTargetDialog = ({ open, onClose, provider, onSaved }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const [form, setForm] = useState(() => toForm(provider));
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const text = (key, values) => t(`settings.backup.${key}`, values);
    const setField = (key) => (value) => { setError(""); setForm(prev => ({ ...prev, [key]: value })); };

    const typeOptions = [
        { value: "local", label: text("providerTypes.local"), icon: mdiHarddisk },
        { value: "smb", label: text("providerTypes.smb"), icon: mdiLanConnect },
        { value: "webdav", label: text("providerTypes.webdav"), icon: mdiCloud },
    ];

    const [formSource, setFormSource] = useState({ open, provider });
    if (formSource.open !== open || formSource.provider !== provider) {
        setFormSource({ open, provider });
        setForm(toForm(provider));
        setError("");
    }

    const handleSubmit = async () => {
        setSaving(true);
        try {
            const { password, ...data } = form;
            if (password) data.password = password;
            if (provider) await patchRequest(`backup/providers/${provider.id}`, data);
            else await postRequest("backup/providers", data);
            sendToast("Success", text(provider ? "providerUpdated" : "providerCreated", { name: form.name }));
            onSaved();
        } catch (requestError) {
            setError(requestError.message || text("errors.providerSaveFailed"));
        } finally {
            setSaving(false);
        }
    };

    const renderField = ([key, labelKey]) => <FormField key={key} label={text(labelKey)} htmlFor={`backup-target-${key}`}>
        <IconInput id={`backup-target-${key}`} type={key === "password" ? "password" : "text"} value={form[key]} setValue={setField(key)}
            autoComplete={key === "password" ? "new-password" : "off"}
            placeholder={key === "password" ? (provider?.hasPassword ? t("common.hints.keepStored") : undefined) : EXAMPLES[labelKey]} />
    </FormField>;

    return <DialogProvider open={open} onClose={onClose} isDirty={() => JSON.stringify(form) !== JSON.stringify(toForm(provider))}>
        <DialogFrame title={provider ? t("common.editName", { name: provider.name }) : text("addProvider")} error={error}
            submitText={provider ? t("common.actions.save") : text("addProvider")} disabled={!form.name.trim()} busy={saving} onCancel={onClose} onSubmit={handleSubmit}>
            <FormField label={text("providerName")} htmlFor="backup-target-name">
                <IconInput id="backup-target-name" value={form.name} setValue={setField("name")} />
            </FormField>
            <FormField label={text("providerType")} htmlFor="backup-target-type">
                <SelectBox id="backup-target-type" options={typeOptions} selected={form.type} setSelected={setField("type")} />
            </FormField>
            {TYPE_FIELDS[form.type].map(renderField)}
        </DialogFrame>
    </DialogProvider>;
};
