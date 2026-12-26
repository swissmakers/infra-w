import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";

const MAX_LENGTH = 500;

export const ConnectionReasonDialog = ({ open, onClose, onConnect, serverName }) => {
    const { t } = useTranslation();
    const [reason, setReason] = useState("");
    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        if (open) setReason("");
    }

    // Enter sends the reason, Shift and Enter starts a new line
    const submitOnEnter = (event) => {
        if (event.key !== "Enter" || event.shiftKey) return;
        event.preventDefault();
        event.currentTarget.form.requestSubmit();
    };

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={t("servers.directConnect.title", { name: serverName })} submitText={t("servers.contextMenu.connect")}
            disabled={!reason.trim()} onCancel={onClose} onSubmit={() => onConnect(reason.trim())}>
            <FormField label={t("servers.connectionReasonDialog.reason")} htmlFor="connection-reason" hint={t("servers.connectionReasonDialog.hint", { count: MAX_LENGTH })}>
                <textarea id="connection-reason" rows={3} maxLength={MAX_LENGTH} value={reason} onChange={event => setReason(event.target.value)} onKeyDown={submitOnEnter}
                    aria-describedby="connection-reason-hint" autoFocus />
            </FormField>
        </DialogFrame>
    </DialogProvider>;
};
