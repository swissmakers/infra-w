import { useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiAccountCircleOutline, mdiKeyOutline } from "@mdi/js";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import { putRequest } from "@/common/utils/RequestUtil.js";

const EMPTY = { firstName: "", lastName: "", username: "", password: "" };

export const CreateUserDialog = ({ open, onClose, loadUsers }) => {
    const { t } = useTranslation();
    const [form, setForm] = useState(EMPTY);
    const [error, setError] = useState("");

    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        setForm(EMPTY);
        setError("");
    }

    const submit = () => putRequest("users", form).then(() => {
        loadUsers();
        onClose();
    }).catch(requestError => setError(requestError.message || t("common.errors.generalError")));

    const field = (key, props) => <FormField label={t(`common.labels.${key}`)} htmlFor={`user-${key}`} hint={key === "password" ? t("common.hints.password", { count: 12 }) : undefined}>
        <IconInput id={`user-${key}`} value={form[key]} setValue={value => { setError(""); setForm(prev => ({ ...prev, [key]: value })); }} {...props} />
    </FormField>;

    return <DialogProvider open={open} onClose={onClose} isDirty={Object.values(form).some(Boolean)}>
        <DialogFrame title={t("settings.users.createNewUser")} submitText={t("settings.users.createNewUser")} error={error} onCancel={onClose} onSubmit={submit}>
            <div className="form-columns">
                {field("firstName")}
                {field("lastName")}
            </div>
            {field("username", { icon: mdiAccountCircleOutline, autoComplete: "off" })}
            {field("password", { icon: mdiKeyOutline, type: "password", autoComplete: "new-password", "aria-describedby": "user-password-hint" })}
        </DialogFrame>
    </DialogProvider>;
};
