import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import UserSearch from "@/common/components/UserSearch";
import { postRequest } from "@/common/utils/RequestUtil.js";
import { useToast } from "@/common/contexts";

export const InviteMemberDialog = ({ open, onClose, organization, refreshMembers }) => {
    const { t } = useTranslation();
    const { sendToast } = useToast();
    const [username, setUsername] = useState("");
    const [error, setError] = useState("");
    const text = (key, values) => t(`settings.organizations.inviteDialog.${key}`, values);

    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        setUsername("");
        setError("");
    }

    const invite = () => postRequest(`organizations/${organization.id}/invite`, { username: username.trim() }).then(() => {
        sendToast("Success", text("sent"));
        refreshMembers();
        onClose();
    }).catch(requestError => setError(requestError.message || text("failed")));

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={text("title", { name: organization.name })} submitText={text("send")} error={error}
            onCancel={onClose} onSubmit={invite} disabled={!username.trim()}>
            <FormField label={text("username")} htmlFor="invite-username" hint={text("hint")}>
                <UserSearch id="invite-username" value={username} onChange={value => { setError(""); setUsername(value); }}
                    onSelect={user => setUsername(user.username)} />
            </FormField>
        </DialogFrame>
    </DialogProvider>;
};
