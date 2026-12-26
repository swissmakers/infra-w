import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiDeleteOutline, mdiKeyVariant, mdiPencilOutline, mdiPlus } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import AddPasskeyDialog from "@/common/components/AddPasskeyDialog";
import Button from "@/common/components/Button";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import RowMenu from "@/common/components/RowMenu";
import { patchRequest, postRequest, getRequest, deleteRequest } from "@/common/utils/RequestUtil.js";
import { formatDay } from "@/common/utils/formatUtils.js";
import { registerPasskey, registrationErrorKey } from "@/common/utils/passkey.js";
import { SettingsSection, SettingsRow, SettingsListItem } from "@/pages/Settings/components/SettingsLayout.jsx";
import PasswordChange from "@/pages/Settings/pages/Account/dialogs/PasswordChange";
import TwoFactorAuthentication from "@/pages/Settings/pages/Account/dialogs/TwoFactorAuthentication";
import { UserContext, useToast } from "@/common/contexts";
import "./styles.sass";

const NameForm = ({ user, onClose, onSaved }) => {
    const { t } = useTranslation();
    const { showError } = useToast();
    const [form, setForm] = useState({ firstName: user.firstName ?? "", lastName: user.lastName ?? "" });
    const [saving, setSaving] = useState(false);

    const save = (event) => {
        event.preventDefault();
        setSaving(true);
        patchRequest("accounts/name", { firstName: form.firstName.trim(), lastName: form.lastName.trim() })
            .then(onSaved).catch(showError).finally(() => setSaving(false));
    };

    return <form className="account-name-form" onSubmit={save}>
        <strong>{t("settings.account.name")}</strong>
        <div className="form-columns">
            {["firstName", "lastName"].map(field => <FormField key={field} label={t(`common.labels.${field}`)} htmlFor={field}>
                <IconInput id={field} value={form[field]} autoFocus={field === "firstName"} setValue={value => setForm(prev => ({ ...prev, [field]: value }))} />
            </FormField>)}
        </div>
        <div className="account-name-actions">
            <Button type="secondary" text={t("common.actions.cancel")} onClick={onClose} />
            <Button buttonType="submit" text={t("common.actions.save")} busy={saving} disabled={!form.firstName.trim() && !form.lastName.trim()} />
        </div>
    </form>;
};

export const Account = () => {
    const { t } = useTranslation();
    const { user, login } = useContext(UserContext);
    const { sendToast, showError } = useToast();
    // which form or dialog is open: "name", "password", "twoFactor", "twoFactorOff" or "passkey"
    const [open, setOpen] = useState(null);
    const [passkeys, setPasskeys] = useState(null);
    const [passkeysFailed, setPasskeysFailed] = useState(false);
    const [passkeyToDelete, setPasskeyToDelete] = useState(null);
    const [editingPasskey, setEditingPasskey] = useState(null);
    const text = (key, values) => t(`settings.account.${key}`, values);
    const close = () => setOpen(null);

    const loadPasskeys = useCallback(() => getRequest("accounts/passkeys").then((loaded) => {
        setPasskeys(loaded);
        setPasskeysFailed(false);
    }).catch(() => setPasskeysFailed(true)), []);

    useEffect(() => { loadPasskeys(); }, [loadPasskeys]);

    if (!user) return null;

    const turnOffTwoFactor = () => postRequest("accounts/totp/disable").then(() => login()).catch(showError);

    const addPasskey = async (name) => {
        close();
        try {
            await registerPasskey(name);
            loadPasskeys();
        } catch (error) {
            sendToast("Error", t(registrationErrorKey(error)));
        }
    };

    const deletePasskey = () => deleteRequest(`accounts/passkeys/${passkeyToDelete.id}`).catch(showError).finally(loadPasskeys);

    const renamePasskey = () => {
        const { id, name } = editingPasskey;
        setEditingPasskey(null);
        if (name.trim()) patchRequest(`accounts/passkeys/${id}`, { name: name.trim() }).catch(showError).finally(loadPasskeys);
    };

    const passkeyName = (passkey) => editingPasskey?.id === passkey.id
        ? <input type="text" value={editingPasskey.name} autoFocus className="passkey-name-input" aria-label={text("passkeys.name")}
            onChange={event => setEditingPasskey({ id: passkey.id, name: event.target.value })} onBlur={renamePasskey}
            onKeyDown={event => {
                if (event.key === "Enter") renamePasskey();
                if (event.key === "Escape") setEditingPasskey(null);
            }} />
        : passkey.name;

    return <div className="account-page">
        <TwoFactorAuthentication open={open === "twoFactor"} onClose={close} />
        <PasswordChange open={open === "password"} onClose={close} />
        <AddPasskeyDialog open={open === "passkey"} onClose={close} onSubmit={addPasskey} />
        <ActionConfirmDialog open={open === "twoFactorOff"} setOpen={close} onConfirm={turnOffTwoFactor}
            title={text("twoFactorOffTitle")} text={text("twoFactorOffConfirm")} action={text("turnOff")} />
        <ActionConfirmDialog open={passkeyToDelete !== null} setOpen={() => setPasskeyToDelete(null)} onConfirm={deletePasskey} danger
            title={t("common.deleteName", { name: passkeyToDelete?.name })} text={text("passkeys.deleteConfirm")} action={text("passkeys.deleteAction")} />

        <SettingsSection>
            {open === "name" ? <NameForm user={user} onClose={close} onSaved={() => { close(); login(); }} />
                : <SettingsRow title={text("name")} description={[user.firstName, user.lastName].filter(Boolean).join(" ") || text("noName", { username: user.username })}>
                    <Button type="secondary" text={text("change")} aria-label={text("changeName")} onClick={() => setOpen("name")} />
                </SettingsRow>}
            {user.authProviderType === "internal" && <SettingsRow title={text("password")} description={text("passwordHint")}>
                <Button type="secondary" text={text("change")} aria-label={t("settings.passwordChange.title")} onClick={() => setOpen("password")} />
            </SettingsRow>}
            <SettingsRow title={text("twoFactor")} description={text(user.totpEnabled ? "twoFactorOn" : "twoFactorOff")}>
                <Button type="secondary" text={text(user.totpEnabled ? "turnOff" : "turnOn")} aria-label={text(user.totpEnabled ? "twoFactorTurnOff" : "twoFactorTurnOn")}
                    onClick={() => setOpen(user.totpEnabled ? "twoFactorOff" : "twoFactor")} />
            </SettingsRow>
        </SettingsSection>

        <SettingsSection title={text("passkeys.sectionTitle")} description={text("passkeys.sectionDescription")}
            actions={<Button type="secondary" text={text("passkeys.addButton")} icon={mdiPlus} onClick={() => setOpen("passkey")} />}>
            {passkeysFailed ? <LoadFailed text={text("passkeys.loadFailed")} onRetry={loadPasskeys} />
                : passkeys?.length === 0 ? <ListEmpty title={text("passkeys.empty")} />
                    : passkeys?.map(passkey => <SettingsListItem key={passkey.id} icon={mdiKeyVariant} title={passkeyName(passkey)}
                        meta={text("passkeys.addedAt", { date: formatDay(passkey.createdAt) })}
                        actions={<RowMenu name={passkey.name} items={[
                            { label: t("common.actions.rename"), icon: mdiPencilOutline, onClick: () => setEditingPasskey({ id: passkey.id, name: passkey.name }) },
                            { label: t("common.actions.delete"), icon: mdiDeleteOutline, danger: true, onClick: () => setPasskeyToDelete(passkey) },
                        ]} />} />)}
        </SettingsSection>
    </div>;
};
