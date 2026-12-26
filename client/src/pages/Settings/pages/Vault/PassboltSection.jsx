import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiAccountKeyOutline, mdiFileUploadOutline, mdiLink, mdiLockOutline } from "@mdi/js";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import LoadFailed from "@/common/components/LoadFailed";
import SaveBar from "@/common/components/SaveBar";
import { useSettingsForm } from "@/common/hooks/useSettingsForm.js";
import { SettingsSection, SettingsListItem, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { deleteRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { UserContext, useToast, useVault } from "@/common/contexts";

const EMPTY_LINK = { userId: "", privateKey: "", passphrase: "" };

const PassboltServer = ({ onSaved }) => {
    const { t } = useTranslation();
    const text = (key, values) => t(`settings.vault.passbolt.${key}`, values);
    const form = useSettingsForm("settings/passbolt", {
        fields: ["url"], saved: result => text(result.url ? "serverSaved" : "serverRemoved"), saveFailed: text("serverSaveFailed"),
    });

    if (form.failed) return <LoadFailed text={text("serverLoadFailed")} onRetry={form.load} />;
    if (!form.values) return null;
    const { url, fingerprint } = form.values;
    return <>
        <SettingsRow title={text("server")} htmlFor="passbolt-server" wide
            description={fingerprint ? text("fingerprint", { fingerprint }) : text("serverDescription")}>
            <IconInput id="passbolt-server" type="url" placeholder="https://passbolt.example.com" value={url || ""} setValue={value => form.set("url", value.trim())} />
        </SettingsRow>
        <SaveBar form={{ ...form, save: () => form.save({ url: url || "" }).then(done => done && onSaved()) }} />
    </>;
};

// Passbolt as the source of identity passwords: the server address (administrators) and the user's own account
export const PassboltSection = () => {
    const { t } = useTranslation();
    const { user } = useContext(UserContext);
    const { status, refresh } = useVault();
    const { sendToast, showError } = useToast();
    const [linking, setLinking] = useState(false);
    const [link, setLink] = useState(EMPTY_LINK);
    const [busy, setBusy] = useState(false);
    const [confirmUnlink, setConfirmUnlink] = useState(false);
    const text = (key, values) => t(`settings.vault.passbolt.${key}`, values);
    const isAdmin = user?.role === "admin";
    const { url, account } = status.passbolt;

    if (!url && !isAdmin) return null;

    const openLink = () => {
        setLink(EMPTY_LINK);
        setLinking(true);
    };

    const submitLink = () => {
        setBusy(true);
        putRequest("vault/passbolt", link)
            .then(() => { setLinking(false); sendToast("Success", text("linked")); return refresh(); })
            .catch(showError).finally(() => setBusy(false));
    };

    const unlink = () => deleteRequest("vault/passbolt").then(() => { sendToast("Success", text("unlinked")); return refresh(); }).catch(showError);

    return <SettingsSection title={text("title")} description={text("description")}>
        {isAdmin && <PassboltServer onSaved={refresh} />}
        {url && (account
            ? <SettingsListItem icon={mdiLink} title={text("linkedAs", { userId: account.userId })} meta={text("keyFingerprint", { fingerprint: account.keyFingerprint })}
                actions={<Button type="secondary" text={text("unlink")} onClick={() => setConfirmUnlink(true)} />} />
            : <SettingsListItem icon={mdiLink} title={text("notLinked")} meta={status.unlocked ? text("linkHint") : text("unlockFirst")} muted
                actions={<Button text={text("link")} disabled={!status.unlocked} onClick={openLink} />} />)}

        <DialogProvider open={linking} onClose={() => setLinking(false)} isDirty={Boolean(link.userId || link.privateKey)}>
            <DialogFrame title={text("dialog.title")} submitText={text("link")} busy={busy} disabled={!link.userId || !link.privateKey}
                onCancel={() => setLinking(false)} onSubmit={submitLink}>
                <p>{text("dialog.description")}</p>
                <FormField label={text("dialog.userId")} htmlFor="passbolt-user" hint={text("dialog.userIdHint")}>
                    <IconInput id="passbolt-user" icon={mdiAccountKeyOutline} value={link.userId} autoComplete="off"
                        setValue={userId => setLink(prev => ({ ...prev, userId }))} aria-describedby="passbolt-user-hint" />
                </FormField>
                <FormField label={text("dialog.privateKey")} htmlFor="passbolt-key" hint={text("dialog.privateKeyHint")}>
                    <IconInput id="passbolt-key" icon={mdiFileUploadOutline} type="file" aria-describedby="passbolt-key-hint"
                        onChange={event => event.target.files[0]?.text().then(privateKey => setLink(prev => ({ ...prev, privateKey })))} />
                </FormField>
                <FormField label={text("dialog.passphrase")} htmlFor="passbolt-passphrase">
                    <IconInput id="passbolt-passphrase" icon={mdiLockOutline} type="password" autoComplete="off" value={link.passphrase}
                        setValue={passphrase => setLink(prev => ({ ...prev, passphrase }))} />
                </FormField>
            </DialogFrame>
        </DialogProvider>
        <ActionConfirmDialog open={confirmUnlink} setOpen={setConfirmUnlink} onConfirm={unlink}
            title={text("unlinkTitle")} text={text("unlinkConfirm")} action={text("unlink")} />
    </SettingsSection>;
};
