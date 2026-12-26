import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiKeyOutline } from "@mdi/js";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import { patchRequest } from "@/common/utils/RequestUtil.js";
import { useToast } from "@/common/contexts";

const MIN_LENGTH = 12;
const EMPTY = { current: "", password: "", confirm: "" };

// without an account it changes the own password, otherwise an administrator sets the one of that account
export const PasswordChange = ({ open, onClose, account }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const [form, setForm] = useState(EMPTY);
    const [error, setError] = useState("");
    const text = (key, values) => t(`settings.passwordChange.${key}`, values);

    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        setForm(EMPTY);
        setError("");
    }

    const changePassword = async () => {
        if (form.password.length < MIN_LENGTH) return setError(text("tooShort", { count: MIN_LENGTH }));
        if (form.password !== form.confirm) return setError(text("mismatch"));
        try {
            if (account) await patchRequest(`users/${account.id}/password`, { password: form.password });
            else await patchRequest("accounts/password", { currentPassword: form.current, password: form.password });
            sendToast("Success", text(account ? "resetSuccess" : "success"));
            onClose();
        } catch (requestError) {
            setError(requestError.message || t("common.errors.generalError"));
        }
    };

    const field = (key, label, autoComplete, hint) => <FormField label={text(label)} htmlFor={`password-${key}`} hint={hint}>
        <IconInput icon={mdiKeyOutline} type="password" id={`password-${key}`} autoComplete={autoComplete} aria-describedby={hint && `password-${key}-hint`}
            value={form[key]} setValue={value => { setError(""); setForm(prev => ({ ...prev, [key]: value })); }} />
    </FormField>;

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={account ? text("resetTitle", { name: account.name }) : text("title")} error={error}
            submitText={text(account ? "resetAction" : "title")} onCancel={onClose} onSubmit={changePassword}>
            <p>{text(account ? "resetDescription" : "description")}</p>
            {!account && field("current", "currentPassword", "current-password")}
            {field("password", "newPassword", "new-password", t("common.hints.password", { count: MIN_LENGTH }))}
            {field("confirm", "confirmPassword", "new-password")}
        </DialogFrame>
    </DialogProvider>;
};
