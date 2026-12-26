import { useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { platformAuthenticatorIsAvailable } from "@simplewebauthn/browser";
import AddPasskeyDialog from "@/common/components/AddPasskeyDialog";
import { getRequest } from "@/common/utils/RequestUtil.js";
import { registerPasskey, registrationErrorKey } from "@/common/utils/passkey.js";
import { UserContext, usePreferences, useToast } from "@/common/contexts";

export const PasskeySetupPrompt = () => {
    const { t } = useTranslation();
    const { user } = useContext(UserContext);
    const { passkeyPromptDismissed, dismissPasskeyPrompt } = usePreferences();
    const { sendToast } = useToast();
    const [open, setOpen] = useState(false);
    const eligible = Boolean(user) && !user.impersonator && !passkeyPromptDismissed;

    useEffect(() => {
        if (!eligible) return;
        let stale = false;
        Promise.all([platformAuthenticatorIsAvailable(), getRequest("accounts/passkeys")])
            .then(([available, passkeys]) => {
                if (!stale && available && passkeys.length === 0) setOpen(true);
            })
            .catch(() => {});
        return () => { stale = true; };
    }, [eligible]);

    const decline = () => {
        setOpen(false);
        dismissPasskeyPrompt();
    };

    const setUp = async (name) => {
        setOpen(false);
        try {
            await registerPasskey(name);
            dismissPasskeyPrompt();
            sendToast("Success", t("common.passkeyPrompt.done"));
        } catch (error) {
            sendToast("Error", t(registrationErrorKey(error)));
        }
    };

    return <AddPasskeyDialog open={open} onClose={decline} onSubmit={setUp}
        title={t("common.passkeyPrompt.title")} description={t("common.passkeyPrompt.description")}
        submitText={t("common.passkeyPrompt.setUp")} cancelText={t("common.passkeyPrompt.notNow")} />;
};
