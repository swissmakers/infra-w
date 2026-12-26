import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiLockOutline } from "@mdi/js";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import { MIN_PASSPHRASE_LENGTH } from "@/common/utils/vaultKeys.js";

// mode "unlock" asks for the recovery passphrase; "setup" and "change" ask for a new one twice
export const VaultDialog = ({ open, mode, onClose, onSubmit, children }) => {
    const { t } = useTranslation();
    const [passphrase, setPassphrase] = useState("");
    const [repeated, setRepeated] = useState("");
    const [busy, setBusy] = useState(false);
    const [wasOpen, setWasOpen] = useState(false);
    if (open !== wasOpen) {
        setWasOpen(open);
        setPassphrase("");
        setRepeated("");
    }

    const choosing = mode !== "unlock";
    const text = (key, values) => t(`common.vault.${key}`, values);
    const problem = !choosing ? null
        : passphrase.length < MIN_PASSPHRASE_LENGTH ? text("tooShort", { count: MIN_PASSPHRASE_LENGTH })
            : passphrase !== repeated ? text("mismatch") : null;

    const submit = async () => {
        setBusy(true);
        await onSubmit(passphrase).finally(() => setBusy(false));
    };

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={text(`${mode}.title`)} submitText={text(`${mode}.submit`)} onCancel={onClose} onSubmit={submit}
            busy={busy} disabled={!passphrase || Boolean(problem)}>
            <p>{text(`${mode}.description`)}</p>
            {children}
            <FormField label={text(choosing ? "newPassphrase" : "passphrase")} htmlFor="vault-passphrase">
                <IconInput id="vault-passphrase" icon={mdiLockOutline} type="password" autoFocus
                    autoComplete={choosing ? "new-password" : "current-password"} value={passphrase} setValue={setPassphrase} />
            </FormField>
            {choosing && <FormField label={text("repeatPassphrase")} htmlFor="vault-passphrase-repeat" hint={(repeated && problem) || text("keepSafe")}>
                <IconInput id="vault-passphrase-repeat" icon={mdiLockOutline} type="password" autoComplete="new-password"
                    value={repeated} setValue={setRepeated} aria-describedby="vault-passphrase-repeat-hint" />
            </FormField>}
        </DialogFrame>
    </DialogProvider>;
};
