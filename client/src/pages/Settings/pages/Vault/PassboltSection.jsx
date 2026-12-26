import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiAccountKeyOutline, mdiFileUploadOutline, mdiLink, mdiLockOutline, mdiWeb } from "@mdi/js";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import { DialogProvider } from "@/common/components/Dialog";
import { SettingsSection, SettingsListItem, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { deleteRequest, getRequest, patchRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { UserContext, useToast, useVault } from "@/common/contexts";

const EMPTY_LINK = { userId: "", privateKey: "", passphrase: "" };

// Passbolt as the source of identity passwords: the server address (administrators) and the user's own account
export const PassboltSection = () => {
    const { t } = useTranslation();
    const { user } = useContext(UserContext);
    const { status, refresh } = useVault();
    const { sendToast, showError } = useToast();
    const [server, setServer] = useState({ url: "", fingerprint: null });
    const [linking, setLinking] = useState(false);
    const [link, setLink] = useState(EMPTY_LINK);
    const [busy, setBusy] = useState(false);
    const text = (key, values) => t(`settings.vault.passbolt.${key}`, values);
    const isAdmin = user?.role === "admin";
    const { url, account } = status.passbolt;

    useEffect(() => {
        if (isAdmin) getRequest("settings/passbolt").then(saved => setServer({ url: saved.url || "", fingerprint: saved.fingerprint })).catch(() => {});
    }, [isAdmin]);

    if (!url && !isAdmin) return null;

    const saveServer = () => patchRequest("settings/passbolt", { url: server.url.trim() })
        .then((saved) => {
            setServer({ url: saved.url || "", fingerprint: saved.fingerprint });
            sendToast("Success", text(saved.url ? "serverSaved" : "serverRemoved"));
            return refresh();
        }).catch(showError);

    const openLink = () => {
        setLink(EMPTY_LINK);
        setLinking(true);
    };

    const submitLink = (event) => {
        event.preventDefault();
        setBusy(true);
        putRequest("vault/passbolt", link)
            .then(() => { setLinking(false); sendToast("Success", text("linked")); return refresh(); })
            .catch(showError).finally(() => setBusy(false));
    };

    const unlink = () => deleteRequest("vault/passbolt").then(() => { sendToast("Success", text("unlinked")); return refresh(); }).catch(showError);

    return <SettingsSection title={text("title")} description={text("description")}>
        {isAdmin && <SettingsRow title={text("server")} htmlFor="passbolt-server"
            description={server.fingerprint ? text("fingerprint", { fingerprint: server.fingerprint }) : text("serverDescription")}>
            <IconInput id="passbolt-server" icon={mdiWeb} type="url" placeholder="https://passbolt.example.com" value={server.url}
                setValue={value => setServer(prev => ({ ...prev, url: value }))} />
            <Button type="secondary" text={t("common.actions.save")} onClick={saveServer} />
        </SettingsRow>}
        {url && (account
            ? <SettingsListItem icon={mdiLink} title={text("linkedAs", { userId: account.userId, interpolation: { escapeValue: false } })} meta={text("keyFingerprint", { fingerprint: account.keyFingerprint })}
                actions={<Button type="secondary" text={text("unlink")} onClick={unlink} />} />
            : <SettingsListItem icon={mdiLink} title={text("notLinked")} meta={status.unlocked ? text("linkHint") : text("unlockFirst")} muted
                actions={<Button text={text("link")} disabled={!status.unlocked} onClick={openLink} />} />)}

        <DialogProvider open={linking} onClose={() => setLinking(false)} isDirty={Boolean(link.userId || link.privateKey)}>
            <form className="vault-dialog" onSubmit={submitLink}>
                <h2>{text("dialog.title")}</h2>
                <p>{text("dialog.description")}</p>
                <div className="form-group">
                    <label htmlFor="passbolt-user">{text("dialog.userId")}</label>
                    <IconInput id="passbolt-user" icon={mdiAccountKeyOutline} required value={link.userId} autoComplete="off"
                        setValue={userId => setLink(prev => ({ ...prev, userId }))} aria-describedby="passbolt-user-hint" />
                    <p className="form-hint" id="passbolt-user-hint">{text("dialog.userIdHint")}</p>
                </div>
                <div className="form-group">
                    <label htmlFor="passbolt-key">{text("dialog.privateKey")}</label>
                    <IconInput id="passbolt-key" icon={mdiFileUploadOutline} type="file" required aria-describedby="passbolt-key-hint"
                        onChange={event => event.target.files[0]?.text().then(privateKey => setLink(prev => ({ ...prev, privateKey })))} />
                    <p className="form-hint" id="passbolt-key-hint">{text("dialog.privateKeyHint")}</p>
                </div>
                <div className="form-group">
                    <label htmlFor="passbolt-passphrase">{text("dialog.passphrase")}</label>
                    <IconInput id="passbolt-passphrase" icon={mdiLockOutline} type="password" autoComplete="off" value={link.passphrase}
                        setValue={passphrase => setLink(prev => ({ ...prev, passphrase }))} />
                </div>
                <div className="vault-dialog-actions">
                    <Button type="secondary" buttonType="button" text={t("common.actions.cancel")} onClick={() => setLinking(false)} />
                    <Button buttonType="submit" text={text("dialog.submit")} busy={busy} disabled={!link.userId || !link.privateKey} />
                </div>
            </form>
        </DialogProvider>
    </SettingsSection>;
};
