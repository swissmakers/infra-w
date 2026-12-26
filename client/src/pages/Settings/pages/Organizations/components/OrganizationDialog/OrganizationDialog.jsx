import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import { patchRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { useToast } from "@/common/contexts";

export const OrganizationDialog = ({ open, onClose, organization = null, refreshOrganizations }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const [error, setError] = useState("");
    const text = (key) => t(`settings.organizations.dialog.${key}`);
    const initial = { name: organization?.name || "", description: organization?.description || "" };
    const [form, setForm] = useState(initial);

    const [source, setSource] = useState({ open, organization });
    if (source.open !== open || source.organization !== organization) {
        setSource({ open, organization });
        setForm(initial);
        setError("");
    }

    const handleSubmit = async () => {
        const data = { name: form.name.trim(), description: form.description.trim() || null };
        try {
            if (organization) await patchRequest(`organizations/${organization.id}`, data);
            else await putRequest("organizations", data);
            sendToast("Success", text(organization ? "messages.updateSuccess" : "messages.createSuccess"));
            refreshOrganizations();
            onClose();
        } catch (requestError) {
            setError(requestError.message || text("messages.saveFailed"));
        }
    };

    const setField = key => value => { setError(""); setForm(prev => ({ ...prev, [key]: value })); };
    const isDirty = form.name !== initial.name || form.description !== initial.description;

    return <DialogProvider open={open} onClose={onClose} isDirty={isDirty}>
        <DialogFrame title={organization ? t("common.editName", { name: organization.name }) : t("settings.organizations.createOrganization")}
            submitText={organization ? t("common.actions.save") : t("settings.organizations.createOrganization")} error={error}
            disabled={!form.name.trim()} onCancel={onClose} onSubmit={handleSubmit}>
            <FormField label={text("fields.name")} htmlFor="organization-name">
                <IconInput id="organization-name" value={form.name} setValue={setField("name")} />
            </FormField>
            <FormField label={text("fields.description")} htmlFor="organization-description">
                <IconInput id="organization-description" value={form.description} setValue={setField("description")} />
            </FormField>
        </DialogFrame>
    </DialogProvider>;
};
