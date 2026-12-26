import { useState } from "react";
import { missingFields } from "@/common/utils/missingFields.js";
import { useTranslation } from "react-i18next";
import { mdiClose, mdiPlus } from "@mdi/js";
import { DialogProvider, DialogFrame, DialogRow } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import { patchRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { useOrganizations } from "@/common/contexts";
import "./styles.sass";

// the server never returns the secret, this placeholder keeps the stored one
const SECRET_UNCHANGED = "********";

const toForm = (provider) => provider ? {
    name: provider.name, issuer: provider.issuer, clientId: provider.clientId, clientSecret: SECRET_UNCHANGED,
    redirectUri: provider.redirectUri, scope: provider.scope, usernameAttribute: provider.usernameAttribute,
    firstNameAttribute: provider.firstNameAttribute, lastNameAttribute: provider.lastNameAttribute,
    groupsClaim: provider.groupsClaim || "groups", adminGroupsText: (provider.adminGroups || []).join("\n"),
    organizationGroups: provider.organizationGroups || [],
} : {
    name: "", issuer: "", clientId: "", clientSecret: "", redirectUri: `${window.location.origin}/api/auth/oidc/callback`,
    scope: "openid profile", usernameAttribute: "preferred_username", firstNameAttribute: "given_name", lastNameAttribute: "family_name",
    groupsClaim: "groups", adminGroupsText: "", organizationGroups: [],
};

export const OidcProviderDialog = ({ open, onClose, provider, onSave }) => {
    const { t } = useTranslation();
    const { organizations } = useOrganizations();
    const [form, setForm] = useState(() => toForm(provider));
    const [page, setPage] = useState("provider");
    const [error, setError] = useState("");
    const [saving, setSaving] = useState(false);
    const text = (key) => t(`settings.authentication.providerDialog.${key}`);

    const [formSource, setFormSource] = useState({ provider, open });
    if (formSource.provider !== provider || formSource.open !== open) {
        setFormSource({ provider, open });
        setForm(toForm(provider));
        setPage("provider");
        setError("");
    }

    const set = (key, value) => { setError(""); setForm(prev => ({ ...prev, [key]: value })); };
    const setMapping = (index, changes) => set("organizationGroups", form.organizationGroups.map((mapping, position) => position === index ? { ...mapping, ...changes } : mapping));

    const handleSubmit = async () => {
        const names = missingFields(["name", "issuer", "clientId", "redirectUri", "scope"].map(key => [text(`fields.${key}`), form[key]]));
        if (names) return setError(t("common.missing", { names }));
        const { clientSecret, adminGroupsText, organizationGroups, ...fields } = form;
        const data = { ...fields, adminGroups: adminGroupsText.split("\n").map(group => group.trim()).filter(Boolean),
            organizationGroups: organizationGroups.filter(mapping => mapping.group.trim() && mapping.organizationId)
                .map(mapping => ({ group: mapping.group.trim(), organizationId: mapping.organizationId })) };
        if (clientSecret && clientSecret !== SECRET_UNCHANGED) data.clientSecret = clientSecret;
        setSaving(true);
        try {
            if (provider) await patchRequest(`auth/providers/admin/oidc/${provider.id}`, data);
            else await putRequest("auth/providers/admin/oidc", { ...data, enabled: true });
            onSave();
            onClose();
        } catch (requestError) {
            setError(requestError.message || text("saveFailed"));
        } finally {
            setSaving(false);
        }
    };

    const field = (key, { hint, ...props } = {}) => <DialogRow key={key} label={text(`fields.${key}`)} hint={hint && text(`fields.${key}Hint`)} htmlFor={`oidc-${key}`}>
        <IconInput id={`oidc-${key}`} value={form[key]} setValue={value => set(key, value)} {...props} />
    </DialogRow>;

    const pages = ["provider", "users", "groups"].map(key => ({ key, label: text(`pages.${key}`) }));

    return <DialogProvider open={open} onClose={onClose} isDirty={() => JSON.stringify(form) !== JSON.stringify(toForm(provider))}>
        <DialogFrame title={provider ? t("common.editName", { name: provider.name }) : text("add")} pages={pages} page={page} onPage={setPage}
            error={error} submitText={provider ? t("common.actions.save") : text("add")} busy={saving} onCancel={onClose} onSubmit={handleSubmit}>
            {page === "provider" && <>
                {field("name", { hint: true })}
                {field("issuer", { type: "url", placeholder: "https://auth.example.com" })}
                {field("clientId", { autoComplete: "off" })}
                {field("clientSecret", { type: "password", autoComplete: "new-password" })}
                {field("redirectUri", { hint: true, type: "url" })}
                {field("scope")}
            </>}
            {page === "users" && <>
                <p>{text("usersDescription")}</p>
                {["usernameAttribute", "firstNameAttribute", "lastNameAttribute"].map(key => field(key))}
            </>}
            {page === "groups" && <>
                <p>{text("groupsDescription")}</p>
                {field("groupsClaim", { hint: true })}
                <DialogRow layout="wide" label={text("fields.adminGroups")} hint={text("fields.adminGroupsHint")} htmlFor="oidc-admin-groups">
                    <textarea id="oidc-admin-groups" rows={3} value={form.adminGroupsText} onChange={event => set("adminGroupsText", event.target.value)} />
                </DialogRow>
                <DialogRow layout="wide" label={text("fields.organizationGroups")} hint={text("fields.organizationGroupsHint")}>
                    <div className="oidc-mappings">
                        {form.organizationGroups.map((mapping, index) => <div className="oidc-mapping" key={index}>
                            <IconInput value={mapping.group} placeholder={text("fields.mappingGroup")} aria-label={text("fields.mappingGroup")}
                                setValue={group => setMapping(index, { group })} />
                            <SelectBox id={`oidc-mapping-${index}`} selected={mapping.organizationId} options={organizations.map(org => ({ value: org.id, label: org.name }))}
                                setSelected={organizationId => setMapping(index, { organizationId })} />
                            <Button icon={mdiClose} title={text("fields.removeMapping")} aria-label={text("fields.removeMapping")}
                                onClick={() => set("organizationGroups", form.organizationGroups.filter((_, position) => position !== index))} />
                        </div>)}
                        <Button type="secondary" icon={mdiPlus} text={text("fields.addMapping")} disabled={!organizations.length}
                            onClick={() => set("organizationGroups", [...form.organizationGroups, { group: "", organizationId: organizations[0]?.id }])} />
                    </div>
                </DialogRow>
            </>}
        </DialogFrame>
    </DialogProvider>;
};
