import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiKeyOutline } from "@mdi/js";
import { QRCodeCanvas } from "qrcode.react";
import { DialogProvider, DialogFrame } from "@/common/components/Dialog";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import LoadFailed from "@/common/components/LoadFailed";
import { getRequest, postRequest } from "@/common/utils/RequestUtil.js";
import { formatTime } from "@/common/utils/formatUtils.js";
import { UserContext } from "@/common/contexts";
import "./styles.sass";

const CODE_LENGTH = 6;

export const TwoFactorAuthentication = ({ open, onClose }) => {
    const { t } = useTranslation();
    const { login } = useContext(UserContext);
    const [code, setCode] = useState("");
    const [error, setError] = useState("");
    const [setup, setSetup] = useState(null);
    const [failed, setFailed] = useState(false);
    const text = (key, values) => t(`settings.account.twoFactorDialog.${key}`, values);

    const [wasOpen, setWasOpen] = useState(open);
    if (open !== wasOpen) {
        setWasOpen(open);
        setCode("");
        setError("");
    }

    const loadSecret = () => getRequest("accounts/totp/secret").then((response) => {
        setSetup(response.secret ? response : null);
        setFailed(false);
    }).catch(() => setFailed(true));

    useEffect(() => {
        if (open) loadSecret();
    }, [open]);

    const enable = () => postRequest("accounts/totp/enable", { code }).then(() => {
        login();
        onClose();
    }).catch(requestError => setError(requestError.serverTime
        ? `${requestError.message} (${text("serverTime", { time: formatTime(requestError.serverTime) })})` : requestError.message));

    return <DialogProvider open={open} onClose={onClose}>
        <DialogFrame title={text("title")} submitText={t("settings.account.turnOn")} error={error} onCancel={onClose} onSubmit={enable} disabled={code.length < CODE_LENGTH || !setup}>
            {failed ? <LoadFailed text={text("loadFailed")} onRetry={loadSecret} /> : <>
                <p>{text("description")}</p>
                <div className="two-factor-setup">
                    <QRCodeCanvas value={setup?.url || ""} size={148} />
                    <code>{setup?.secret}</code>
                </div>
            </>}
            <FormField label={text("code")} htmlFor="totp-code">
                <IconInput id="totp-code" icon={mdiKeyOutline} inputMode="numeric" autoComplete="one-time-code" maxLength={CODE_LENGTH}
                    value={code} setValue={value => { setError(""); setCode(value.replace(/\D/g, "")); }} />
            </FormField>
        </DialogFrame>
    </DialogProvider>;
};
