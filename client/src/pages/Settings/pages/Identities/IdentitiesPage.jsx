import { useContext, useEffect, useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import { mdiPlus, mdiDeleteOutline, mdiKeyVariant, mdiLockOutline, mdiAccountOutline, mdiDomain } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import ListEmpty from "@/common/components/ListEmpty";
import RowMenu from "@/common/components/RowMenu";
import SelectBox from "@/common/components/SelectBox";
import { deleteRequest } from "@/common/utils/RequestUtil.js";
import { SettingsSection, SettingsListItem } from "@/pages/Settings/components/SettingsLayout.jsx";
import IdentityDialog from "./components/IdentityDialog";
import { IdentityContext, useToast, useOrganizations } from "@/common/contexts";

export const IdentitiesPage = () => {
    const { t } = useTranslation();
    const { identities, loadIdentities } = useContext(IdentityContext);
    const { sendToast, showError } = useToast();
    const { organizations } = useOrganizations();
    const [dialog, setDialog] = useState({ open: false, identity: null });
    const [pendingDelete, setPendingDelete] = useState(null);
    const [selectedScope, setSelectedScope] = useState(null);
    const text = (key, values) => t(`settings.identities.${key}`, values);

    useEffect(() => {
        loadIdentities();
    }, [loadIdentities]);

    const scopeOptions = useMemo(() => [
        { value: null, label: t("settings.identities.personal"), icon: mdiAccountOutline },
        ...organizations.map(org => ({ value: org.id, label: org.name, icon: mdiDomain })),
    ], [organizations, t]);

    const shown = (identities || []).filter(identity => selectedScope === null
        ? identity.scope === "personal" : identity.scope === "organization" && identity.organizationId === selectedScope);

    // shared identities are changed by the owner and managers; members see what they can use
    const canManage = selectedScope === null || organizations.find(org => org.id === selectedScope)?.role !== "member";

    const closeDialog = () => {
        setDialog({ open: false, identity: null });
        loadIdentities();
    };

    const deleteIdentity = () => deleteRequest(`identities/${pendingDelete.id}`).then(() => {
        sendToast("Success", text("deleteSuccess"));
        loadIdentities();
    }).catch(error => showError(error, text("deleteFailed")));

    const kind = identity => text(identity.source === "passbolt" ? "passbolt" : identity.type === "ssh" ? "sshKey" : "password");

    return <>
        <SettingsSection actions={<>
            {scopeOptions.length > 1 && <SelectBox options={scopeOptions} selected={selectedScope} setSelected={setSelectedScope} />}
            {canManage && <Button text={text("createIdentity")} icon={mdiPlus} onClick={() => setDialog({ open: true, identity: null })} />}
        </>}>
            {identities === null ? <p className="settings-empty" role="status">{t("common.loading")}</p>
                : shown.length === 0 ? <ListEmpty title={text("empty")} text={text(canManage ? "emptyHint" : "emptyMemberHint")} />
                    : shown.map(identity => <SettingsListItem key={identity.id} icon={identity.type === "ssh" ? mdiKeyVariant : mdiLockOutline} title={identity.name}
                        meta={`${identity.username || text("noUsername")} · ${kind(identity)}`}
                        actions={canManage && <>
                            <Button type="secondary" text={t("common.actions.edit")} onClick={() => setDialog({ open: true, identity })} />
                            <RowMenu name={identity.name} items={[
                                { label: t("common.actions.delete"), icon: mdiDeleteOutline, danger: true, onClick: () => setPendingDelete(identity) },
                            ]} />
                        </>} />)}
        </SettingsSection>

        <IdentityDialog open={dialog.open} onClose={closeDialog} identity={dialog.identity} organizationId={selectedScope} />

        <ActionConfirmDialog open={pendingDelete !== null} setOpen={open => !open && setPendingDelete(null)} onConfirm={deleteIdentity} danger
            title={t("common.deleteName", { name: pendingDelete?.name })} text={text("deleteConfirm")} action={text("deleteIdentity")} />
    </>;
};
