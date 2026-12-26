import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import { useCopyToClipboard } from "@/common/hooks/useCopyToClipboard.js";

export const MessageBoxDialog = ({ open, onClose, messageData }) => {
    const { t } = useTranslation();
    const copyToClipboard = useCopyToClipboard();
    if (!messageData) return null;

    const message = messageData.message.replace(/\\n/g, "\n");
    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={messageData.title} onCancel={onClose}
            extra={<Button type="secondary" text={t("common.actions.copy")} onClick={() => copyToClipboard(`${messageData.title}\n\n${message}`)} />}>
            <p className="script-message">{message}</p>
        </DialogFrame>
    </DialogProvider>;
};
