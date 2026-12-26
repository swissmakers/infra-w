import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiLockOutline } from "@mdi/js";
import { DialogProvider } from "@/common/components/Dialog";
import IconInput from "@/common/components/IconInput";
import Button from "@/common/components/Button";
import { MIN_PASSPHRASE_LENGTH } from "@/common/utils/vaultKeys.js";
import "./styles.sass";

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

    const submit = async (event) => {
        event.preventDefault();
        setBusy(true);
        await onSubmit(passphrase).finally(() => setBusy(false));
    };

    return <DialogProvider open={open} onClose={onClose}>
        <form className="vault-dialog" onSubmit={submit}>
            <h2>{text(`${mode}.title`)}</h2>
            <p>{text(`${mode}.description`)}</p>
            {children}
            <div className="form-group">
                <label htmlFor="vault-passphrase">{text(choosing ? "newPassphrase" : "passphrase")}</label>
                <IconInput id="vault-passphrase" icon={mdiLockOutline} type="password" autoFocus required
                    autoComplete={choosing ? "new-password" : "current-password"} value={passphrase} setValue={setPassphrase} />
            </div>
            {choosing && <div className="form-group">
                <label htmlFor="vault-passphrase-repeat">{text("repeatPassphrase")}</label>
                <IconInput id="vault-passphrase-repeat" icon={mdiLockOutline} type="password" required autoComplete="new-password"
                    value={repeated} setValue={setRepeated} aria-describedby="vault-passphrase-hint" />
                <p className="form-hint" id="vault-passphrase-hint">{(repeated && problem) || text("keepSafe")}</p>
            </div>}
            <div className="vault-dialog-actions">
                <Button type="secondary" buttonType="button" text={t("common.actions.cancel")} onClick={onClose} />
                <Button buttonType="submit" text={text(`${mode}.submit`)} busy={busy} disabled={!passphrase || Boolean(problem)} />
            </div>
        </form>
    </DialogProvider>;
};
