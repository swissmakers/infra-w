import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiFingerprint, mdiFormTextboxPassword, mdiLockOpenVariantOutline, mdiLockOutline, mdiShieldLockOutline } from "@mdi/js";
import Button from "@/common/components/Button";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import ListEmpty from "@/common/components/ListEmpty";
import VaultDialog from "@/common/components/VaultDialog";
import { SettingsSection, SettingsListItem, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { deleteRequest, postRequest, putRequest } from "@/common/utils/RequestUtil.js";
import { newPassphraseDerivation, passkeyVaultKey, passphraseKey, vaultSupported } from "@/common/utils/vaultKeys.js";
import { PassboltSection } from "@/pages/Settings/pages/Vault/PassboltSection.jsx";
import { useToast, useVault } from "@/common/contexts";

export const Vault = () => {
    const { t } = useTranslation();
    const { status, refresh, lock, requestUnlock } = useVault();
    const { sendToast, showError } = useToast();
    // "setup" or "change": the passphrase dialog; "disable" or "reset": the confirmation
    const [pending, setPending] = useState(null);
    const text = (key, values) => t(`settings.vault.${key}`, values);

    if (!status) return null;
    const state = !status.enabled ? "off" : status.unlocked ? "unlocked" : "locked";

    const done = (message) => {
        setPending(null);
        sendToast("Success", text(message));
        return refresh();
    };

    const savePassphrase = async (passphrase) => {
        const derivation = newPassphraseDerivation();
        const body = { kek: await passphraseKey(passphrase, derivation), ...derivation };
        return (pending === "setup" ? postRequest("vault", body) : putRequest("vault/keys", body))
            .then(() => done(pending === "setup" ? "enabled" : "passphraseChanged")).catch(showError);
    };

    // one touch of that passkey gives the key that will open the vault with it
    const enrolPasskey = async (passkey) => {
        const key = await passkeyVaultKey([passkey.credentialId]).catch(() => undefined);
        if (key) await putRequest("vault/keys", key).then(() => done("passkeyAdded")).catch(showError);
        else if (key === null) sendToast("Error", text("passkeyUnsupported"));
    };

    const stopPasskey = (passkey) => deleteRequest(`vault/keys/${passkey.id}`).then(() => done("passkeyRemoved")).catch(showError);

    const remove = () => (pending === "disable" ? deleteRequest("vault") : postRequest("vault/reset"))
        .then(() => done(pending === "disable" ? "disabled" : "resetDone")).catch(showError);

    return <>
        <SettingsSection title={text("status")} description={text("description")}
            badge={<span className={`settings-status ${state === "unlocked" ? "positive" : state === "locked" ? "warning" : ""}`}>{text(`state.${state}`)}</span>}
            actions={state === "off" ? <Button icon={mdiShieldLockOutline} text={text("setUp")} disabled={!vaultSupported()} onClick={() => setPending("setup")} />
                : state === "locked" ? <Button icon={mdiLockOpenVariantOutline} text={text("unlock")} onClick={requestUnlock} />
                    : <Button type="secondary" icon={mdiLockOutline} text={text("lock")} onClick={lock} />}>
            {state === "off" ? <p className="settings-empty">{text(vaultSupported() ? "offHint" : "needsHttps")}</p>
                : <SettingsListItem icon={mdiFormTextboxPassword} title={text("passphrase")} meta={text("passphraseHint")}
                    actions={<Button type="secondary" text={text("changePassphrase")} disabled={state !== "unlocked"} onClick={() => setPending("change")} />} />}
        </SettingsSection>

        {state !== "off" && <SettingsSection title={text("passkeys")} description={text("passkeysDescription")}>
            {status.passkeys.length ? status.passkeys.map(passkey => <SettingsListItem key={passkey.id} icon={mdiFingerprint} title={passkey.name}
                meta={text(passkey.unlocks ? "passkeyUnlocks" : "passkeySignInOnly")}
                actions={passkey.unlocks
                    ? <Button type="secondary" text={text("stopPasskey")} onClick={() => stopPasskey(passkey)} />
                    : <Button type="secondary" text={text("usePasskey")} disabled={state !== "unlocked"} onClick={() => enrolPasskey(passkey)} />} />)
                : <ListEmpty title={text("noPasskeys")} text={text("noPasskeysHint")} />}
        </SettingsSection>}

        {state !== "off" && <PassboltSection />}

        {state !== "off" && <SettingsSection title={text("removeTitle")}>
            <SettingsRow title={text("disable")} description={text("disableDescription")}>
                <Button type="secondary" text={text("disable")} disabled={state !== "unlocked"} onClick={() => setPending("disable")} />
            </SettingsRow>
            <SettingsRow title={text("reset")} description={text("resetDescription")}>
                <Button type="secondary" text={text("reset")} onClick={() => setPending("reset")} />
            </SettingsRow>
        </SettingsSection>}

        <VaultDialog open={pending === "setup" || pending === "change"} mode={pending === "change" ? "change" : "setup"}
            onClose={() => setPending(null)} onSubmit={savePassphrase} />
        <ActionConfirmDialog open={pending === "disable" || pending === "reset"} setOpen={open => !open && setPending(null)} onConfirm={remove}
            danger={pending === "reset"} title={text(pending === "reset" ? "resetTitle" : "disableTitle")}
            text={text(pending === "reset" ? "resetConfirm" : "disableConfirm")} action={text(pending === "reset" ? "reset" : "disable")} />
    </>;
};
