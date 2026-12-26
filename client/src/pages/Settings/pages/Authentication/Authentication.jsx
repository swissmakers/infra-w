import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiDeleteOutline, mdiLockOutline, mdiPencilOutline, mdiPlus, mdiServerOutline } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import LoadFailed from "@/common/components/LoadFailed";
import NumberInput from "@/common/components/NumberInput";
import RowMenu from "@/common/components/RowMenu";
import SaveBar from "@/common/components/SaveBar";
import ToggleSwitch from "@/common/components/ToggleSwitch";
import { useSettingsForm } from "@/common/hooks/useSettingsForm.js";
import { getProviderIcon } from "@/common/utils/iconUtils";
import { deleteRequest, getRequest, patchRequest } from "@/common/utils/RequestUtil.js";
import { SettingsSection, SettingsListItem, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { useToast } from "@/common/contexts";
import LDAPProviderDialog from "./components/LDAPProviderDialog";
import OidcProviderDialog from "./components/OidcProviderDialog";

const SessionLifetime = () => {
    const { t } = useTranslation();
    const text = key => t(`settings.authentication.sessions.${key}`);
    const form = useSettingsForm("settings", { fields: ["sessionIdleHours", "sessionMaxDays"], saved: text("saved"), saveFailed: text("saveFailed") });

    const field = (key, unit, max) => <SettingsRow title={text(key)} description={text(`${key}Description`)} htmlFor={key}>
        <NumberInput id={key} min={1} max={max} value={form.values[key]} onChange={value => form.set(key, value)} />
        <span className="settings-unit">{t(`common.units.${unit}`)}</span>
    </SettingsRow>;

    return <SettingsSection title={text("title")} description={text("description")}>
        {form.failed ? <LoadFailed text={text("loadFailed")} onRetry={form.load} />
            : form.values ? <>
                {field("sessionIdleHours", "hours", 720)}
                {field("sessionMaxDays", "days", 365)}
                <SaveBar form={form} />
            </> : <p className="settings-empty" role="status">{t("common.loading")}</p>}
    </SettingsSection>;
};

export const Authentication = () => {
    const { t } = useTranslation();
    const { showError } = useToast();
    const [providers, setProviders] = useState({ oidc: [], ldap: [] });
    const [failed, setFailed] = useState(false);
    // type and provider of the open dialog, without a provider it adds one
    const [dialog, setDialog] = useState({ type: null, provider: null });
    const [pendingDelete, setPendingDelete] = useState(null);
    const [pendingSwitch, setPendingSwitch] = useState(null);
    const text = (key, values) => t(`settings.authentication.${key}`, values);

    const loadProviders = useCallback(() => getRequest("auth/providers/admin").then((response) => {
        setProviders({ oidc: response.oidc || [], ldap: response.ldap || [] });
        setFailed(false);
    }).catch(() => setFailed(true)), []);

    useEffect(() => { loadProviders(); }, [loadProviders]);

    const deleteProvider = () => deleteRequest(`auth/providers/admin/${pendingDelete.type}/${pendingDelete.provider.id}`).then(loadProviders)
        .catch(error => showError(error, text("errors.deleteProvider")));

    const toggleProvider = (type, provider, enabled) => patchRequest(`auth/providers/admin/${type}/${provider.id}`, { enabled }).then(loadProviders)
        .catch(error => showError(error, text("errors.toggleProvider")));

    const rows = [
        ...providers.oidc.map(provider => provider.isInternal
            ? { provider, type: "oidc", icon: mdiLockOutline, name: text("internalProviderName"), badge: text("system"), meta: text("systemDescription") }
            : { provider, type: "oidc", icon: getProviderIcon(provider), name: provider.name, badge: "OpenID Connect", meta: provider.issuer }),
        ...providers.ldap.map(provider => ({ provider, type: "ldap", icon: mdiServerOutline, name: provider.name, badge: "LDAP", meta: [
            `${provider.host}:${provider.port}`,
            text("ldapDialog.summary.organizations", { count: provider.organizationIds?.length || 0 }),
            text("ldapDialog.summary.adminGroups", { count: provider.adminGroupDNs?.length || 0 }),
        ].join(" · ") })),
    ];

    // only one LDAP directory or the built-in accounts can be on
    const switchedOffBy = ({ type, provider }) => rows.filter(row => row.provider.enabled && row.provider !== provider
        && (row.type === "ldap" || row.provider.isInternal) && (type === "ldap" || provider.isInternal)).map(({ name }) => name);

    const changeEnabled = (row, enabled) => {
        const others = enabled ? switchedOffBy(row) : [];
        if (others.length) setPendingSwitch({ ...row, others: others.join(", ") });
        else toggleProvider(row.type, row.provider, enabled);
    };

    const closeDialog = () => setDialog({ type: null, provider: null });

    return <>
        <SessionLifetime />

        <SettingsSection title={text("providers")} actions={<>
            <Button type="secondary" icon={mdiPlus} text={text("addLdapProvider")} onClick={() => setDialog({ type: "ldap", provider: null })} />
            <Button type="secondary" icon={mdiPlus} text={text("addProvider")} onClick={() => setDialog({ type: "oidc", provider: null })} />
        </>}>
            {failed ? <LoadFailed text={text("errors.loadProviders")} onRetry={loadProviders} />
                : rows.map((row) => {
                    const { provider, type, icon, name, badge, meta } = row;
                    return <SettingsListItem key={`${type}-${provider.id}`} icon={icon} title={name} badge={<span className="settings-status">{badge}</span>} meta={meta} actions={<>
                        <RowMenu name={name} items={!provider.isInternal ? [
                            { label: t("common.actions.edit"), icon: mdiPencilOutline, onClick: () => setDialog({ type, provider }) },
                            { label: t("common.actions.delete"), icon: mdiDeleteOutline, danger: true, onClick: () => setPendingDelete({ type, provider }) },
                        ] : []} />
                        <ToggleSwitch checked={provider.enabled} id={`${type}-toggle-${provider.id}`} aria-label={t("common.turnOnName", { name })}
                            onChange={enabled => changeEnabled(row, enabled)} />
                    </>} />;
                })}
        </SettingsSection>

        <OidcProviderDialog open={dialog.type === "oidc"} provider={dialog.provider} onClose={closeDialog} onSave={loadProviders} />
        <LDAPProviderDialog open={dialog.type === "ldap"} provider={dialog.provider} onClose={closeDialog} onSave={loadProviders} />

        <ActionConfirmDialog open={pendingSwitch !== null} setOpen={open => !open && setPendingSwitch(null)}
            onConfirm={() => toggleProvider(pendingSwitch.type, pendingSwitch.provider, true)} title={text("switchTitle", { name: pendingSwitch?.name })}
            text={text("switchConfirm", { name: pendingSwitch?.name, others: pendingSwitch?.others })} action={text("switchAction")} />
        <ActionConfirmDialog open={pendingDelete !== null} setOpen={open => !open && setPendingDelete(null)} onConfirm={deleteProvider} danger
            title={t("common.deleteName", { name: pendingDelete?.provider.name })} text={text("deleteConfirm")} action={text("deleteProvider")} />
    </>;
};
