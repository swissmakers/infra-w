import { useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiFingerprint } from "@mdi/js";
import VaultDialog from "@/common/components/VaultDialog";
import Button from "@/common/components/Button";
import { EVENT_TYPES } from "@/common/hooks/useStateStream.js";
import { getRequest, postRequest } from "@/common/utils/RequestUtil.js";
import { passkeyVaultKey, passphraseKey } from "@/common/utils/vaultKeys.js";
import { StateStreamContext, UserContext, VaultContext, useToast } from "@/common/contexts";

// The credential vault of the signed-in user: its state, and the dialog that unlocks it
// when the user asks or when the server needs a credential from it.
export const VaultProvider = ({ children }) => {
    const { t } = useTranslation();
    const { user } = useContext(UserContext);
    const { registerHandler } = useContext(StateStreamContext);
    const { sendToast, showError } = useToast();
    const [loaded, setLoaded] = useState({ userId: null, status: null });
    // "server": a connection is waiting for the vault; "user": the user chose to unlock
    const [unlocking, setUnlocking] = useState(null);

    const userId = user && !user.impersonator ? user.id : null;
    const status = loaded.userId === userId ? loaded.status : null;

    const refresh = useCallback(() => (userId ? getRequest("vault").then(status => setLoaded({ userId, status })).catch(() => {}) : Promise.resolve()), [userId]);
    useEffect(() => { refresh(); }, [refresh]);
    useEffect(() => registerHandler(EVENT_TYPES.VAULT_UNLOCK_REQUIRED, () => setUnlocking("server")), [registerHandler]);

    const unlockWith = useCallback(async (body) => {
        try {
            await postRequest("vault/unlock", body);
            setUnlocking(null);
            await refresh();
        } catch (error) {
            if (error.status === 401) sendToast("Error", t(`common.vault.${body.credentialId ? "wrongPasskey" : "wrongPassphrase"}`));
            else showError(error);
        }
    }, [refresh, sendToast, showError, t]);

    const unlockWithPassphrase = useCallback(async (passphrase) => unlockWith({ kek: await passphraseKey(passphrase, status.passphrase) }), [unlockWith, status]);

    const unlockingPasskeys = status?.passkeys.filter(passkey => passkey.unlocks).map(passkey => passkey.credentialId) || [];
    const unlockWithPasskey = async () => {
        // a cancelled prompt leaves the dialog as it is
        const key = await passkeyVaultKey(unlockingPasskeys).catch(() => undefined);
        if (key) await unlockWith(key);
        else if (key === null) sendToast("Error", t("common.vault.wrongPasskey"));
    };

    const dismiss = () => {
        if (unlocking === "server") postRequest("vault/unlock", { cancel: true }).catch(() => {});
        setUnlocking(null);
    };

    const lock = useCallback(() => postRequest("vault/lock").then(refresh).catch(showError), [refresh, showError]);
    const requestUnlock = useCallback(() => setUnlocking("user"), []);

    const value = useMemo(() => ({ status, refresh, lock, requestUnlock }), [status, refresh, lock, requestUnlock]);

    return <VaultContext.Provider value={value}>
        {children}
        <VaultDialog open={Boolean(unlocking && status?.enabled)} mode="unlock" onClose={dismiss} onSubmit={unlockWithPassphrase}>
            {unlockingPasskeys.length > 0 && <Button buttonType="button" icon={mdiFingerprint} text={t("common.vault.unlockWithPasskey")} onClick={unlockWithPasskey} />}
        </VaultDialog>
    </VaultContext.Provider>;
};
