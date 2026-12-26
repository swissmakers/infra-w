import { useState } from "react";
import { useTranslation } from "react-i18next";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";

// the running script waits for this answer, so the dialog only closes with one or by stopping the script
export const InputDialog = ({ open, onSubmit, onCancel, prompt }) => {
    const { t } = useTranslation();
    const [value, setValue] = useState("");

    const [shownPrompt, setShownPrompt] = useState(null);
    if (prompt !== shownPrompt) {
        setShownPrompt(prompt);
        if (prompt) setValue(prompt.default || "");
    }

    if (!prompt) return null;

    const type = prompt.inputType || prompt.type;
    const stopText = t("servers.scriptDialogs.stopScript");
    const frame = { size: type === "confirm" ? "confirm" : "", title: prompt.prompt };

    return <DialogProvider open={open} disableClosing>
        {type === "confirm" ? <DialogFrame {...frame} extra={<Button type="secondary" text={stopText} onClick={onCancel} />}
            cancelText={t("common.no")} submitText={t("common.yes")} onCancel={() => onSubmit("No")} onSubmit={() => onSubmit("Yes")} />
            : type === "select" ? <DialogFrame {...frame} cancelText={stopText} onCancel={onCancel}>
                <div className="script-options">
                    {prompt.options.map(option => <Button key={option} type="secondary" text={option} onClick={() => onSubmit(option)} />)}
                </div>
            </DialogFrame>
                : <DialogFrame {...frame} cancelText={stopText} submitText={t("common.actions.continue")} onCancel={onCancel} onSubmit={() => onSubmit(value)}
                    disabled={type === "password" ? !value : !value.trim()}>
                    <IconInput type={type === "password" ? "password" : "text"} autoComplete="off" value={value} setValue={setValue} aria-label={prompt.prompt} autoFocus />
                </DialogFrame>}
    </DialogProvider>;
};
