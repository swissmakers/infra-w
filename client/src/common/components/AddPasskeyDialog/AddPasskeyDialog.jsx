import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";

export const AddPasskeyDialog = ({ open, onClose, onSubmit, title, description, submitText, cancelText }) => {
    const { t } = useTranslation();
    const [name, setName] = useState("");
    const [wasOpen, setWasOpen] = useState(false);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) setName(t("settings.account.passkeys.defaultName"));
    }

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={title ?? t("settings.account.passkeys.addButton")} submitText={submitText ?? t("settings.account.passkeys.addButton")} cancelText={cancelText}
            onCancel={onClose} onSubmit={() => onSubmit(name.trim())} disabled={!name.trim()}>
            <p>{description ?? t("settings.account.passkeys.addDialogDescription")}</p>
            <FormField label={t("settings.account.passkeys.name")} htmlFor="passkey-name">
                <IconInput id="passkey-name" value={name} setValue={setName} />
            </FormField>
        </DialogFrame>
    </DialogProvider>;
};
