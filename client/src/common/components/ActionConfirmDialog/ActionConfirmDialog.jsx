import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import { LAYERS } from "@/common/utils/layers.js";

// title names the action and its object, text says what is lost, action is the verb on the button
export const ActionConfirmDialog = ({ open, setOpen, onConfirm, title, text, action, danger, zIndex = LAYERS.confirm }) => {
    const confirm = () => {
        setOpen(false);
        onConfirm();
    };

    return <DialogProvider onClose={() => setOpen(false)} open={open} zIndex={zIndex}>
        <DialogFrame size="confirm" title={title} submitText={action} danger={danger} onCancel={() => setOpen(false)} onSubmit={confirm}>
            {text && <p>{text}</p>}
        </DialogFrame>
    </DialogProvider>;
};
