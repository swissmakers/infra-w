import { DialogProvider } from "@/common/components/Dialog";
import InfraWLogo from "@/common/components/InfraWLogo";
import "./styles.sass";
import Button from "@/common/components/Button";
import FormField from "@/common/components/FormField";
import Input from "@/common/components/IconInput";
import { mdiAccountCircleOutline, mdiKeyOutline, mdiFingerprint } from "@mdi/js";
import { useContext, useEffect, useEffectEvent, useState } from "react";
import { getRequest, request } from "@/common/utils/RequestUtil.js";
import { useTranslation } from "react-i18next";
import { getProviderIcon } from "@/common/utils/iconUtils";
import { passkeyErrorKey, signInWithPasskey } from "@/common/utils/passkey.js";
import { UserContext, useToast } from "@/common/contexts";

export const LoginDialog = ({ open }) => {
    const { t } = useTranslation();

    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [code, setCode] = useState("");
    const [providers, setProviders] = useState([]);
    const [internalAuthEnabled, setInternalAuthEnabled] = useState(true);
    const [passkeyLoading, setPasskeyLoading] = useState(false);

    const { sendToast, showError } = useToast();

    const [totpRequired, setTotpRequired] = useState(false);

    const { updateSessionToken, firstTimeSetup } = useContext(UserContext);

    const isInternalAuthEnabled = () => {
        if (firstTimeSetup) return true;
        return internalAuthEnabled;
    };

    const handleOIDCLogin = async (providerId) => {
        try {
            const response = await request("auth/oidc/login/" + providerId, "POST");
            if (response.url) {
                window.location.href = response.url;
            }
        } catch (error) {
            showError(error, t('common.errors.ssoLoginFailed'));
        }
    };

    const loadProviders = useEffectEvent(() => getRequest("auth/providers")
        .then((providers) => {
            const internalProvider = providers.find(p => p.isInternal);
            const externalProviders = providers.filter(p => !p.isInternal && p.enabled);

            const internalAuthEnabled = internalProvider ? Boolean(internalProvider.enabled) : false;
            setInternalAuthEnabled(internalAuthEnabled);
            setProviders(externalProviders);

            if (!firstTimeSetup && externalProviders.length === 1 && !internalAuthEnabled) {
                setTimeout(() => {
                    handleOIDCLogin(externalProviders[0].id);
                }, 300);
            }
        })
        .catch((error) => {
            sendToast("Error", t('common.errors.loadingAuthProviders', { error: error }));
        }));

    useEffect(() => {
        if (open) {
            loadProviders();
        }
    }, [open]);

    const createAccountFirst = async () => {
        try {
            await request("accounts/register", "POST", { username, password, firstName, lastName });
            return true;
        } catch (error) {
            showError(error, t('common.errors.generalError'));
            return false;
        }
    };

    const submit = async (event) => {
        event.preventDefault();

        if (!isInternalAuthEnabled()) {
            sendToast("Error", t('common.errors.internalAuthDisabled'));
            return;
        }

        if (firstTimeSetup && !await createAccountFirst()) return;

        try {
            const { token } = await request("auth/login", "POST", {
                username,
                password,
                code: totpRequired ? code : undefined,
            });
            updateSessionToken(token);
        } catch (error) {
            if (error.code === 202) return setTotpRequired(true);
            const messages = { 201: "common.errors.invalidCredentials", 203: "common.errors.invalidTwoFactor", 205: "common.errors.accountLocked", 403: "common.errors.internalAuthDisabled" };
            sendToast("Error", messages[error.code] ? t(messages[error.code]) : error.message || t('common.errors.generalError'));
        }
    };

    const handlePasskeyLogin = async () => {
        setPasskeyLoading(true);

        try {
            updateSessionToken(await signInWithPasskey());
        } catch (error) {
            const key = passkeyErrorKey(error, "signIn");
            if (key) sendToast("Error", t(`common.passkeyErrors.${key}`));
            else if (error.code === 205) sendToast("Error", t('common.errors.accountLocked'));
            else showError(error, t('common.errors.passkeyLoginFailed'));
        } finally {
            setPasskeyLoading(false);
        }
    };

    const passwordForm = isInternalAuthEnabled();
    const field = (id, label, value, setValue, props) => <FormField label={label} htmlFor={id}>
        <Input id={id} required value={value} setValue={setValue} {...props} />
    </FormField>;

    return (
        <DialogProvider disableClosing open={open}>
            <div className="login-dialog">
                <div className="login-logo">
                    <InfraWLogo size={48} />
                    <h1>{t(firstTimeSetup ? "common.loginDialog.registrationTitle" : "common.loginDialog.title")}</h1>
                </div>
                <form className="login-form" onSubmit={submit}>
                    {firstTimeSetup && <>
                        <p>{t("common.loginDialog.registrationText")}</p>
                        <div className="form-columns">
                            {field("firstName", t("common.labels.firstName"), firstName, setFirstName, { autoComplete: "given-name" })}
                            {field("lastName", t("common.labels.lastName"), lastName, setLastName, { autoComplete: "family-name" })}
                        </div>
                    </>}

                    {passwordForm && !totpRequired && <>
                        {field("username", t("common.labels.username"), username, setUsername, { icon: mdiAccountCircleOutline, autoComplete: "username" })}
                        <FormField label={t("common.labels.password")} htmlFor="password" hint={firstTimeSetup ? t("common.hints.password", { count: 12 }) : undefined}>
                            <Input type="password" id="password" required icon={mdiKeyOutline} autoComplete={firstTimeSetup ? "new-password" : "current-password"}
                                aria-describedby={firstTimeSetup ? "password-hint" : undefined} value={password} setValue={setPassword} />
                        </FormField>
                    </>}

                    {totpRequired && <FormField label={t("common.labels.twoFactorCode")} htmlFor="code" hint={t("common.loginDialog.codeHint")}>
                        <Input id="code" required inputMode="numeric" autoComplete="one-time-code" aria-describedby="code-hint" autoFocus value={code} setValue={setCode} />
                    </FormField>}

                    {passwordForm && <Button buttonType="submit" text={t(firstTimeSetup ? "common.actions.createAccount" : "common.actions.login")} />}

                    {!firstTimeSetup && !totpRequired && <>
                        {passwordForm && <div className="login-divider">{t("common.loginDialog.or")}</div>}
                        <div className="login-providers">
                            <Button type="secondary" icon={mdiFingerprint} text={t("common.loginDialog.signInWithPasskey")} onClick={handlePasskeyLogin} busy={passkeyLoading} />
                            {providers.map(provider => <Button key={provider.id} type="secondary" icon={getProviderIcon(provider)} text={provider.name}
                                onClick={() => handleOIDCLogin(provider.id)} />)}
                        </div>
                        {!passwordForm && providers.length === 0 && <p>{t("common.loginDialog.noAuthMethodsAvailable")}</p>}
                    </>}
                </form>
                <p className="login-credit">
                    {t("common.branding.by")}{" "}
                    <a href="https://swissmakers.ch" target="_blank" rel="noopener noreferrer">Swissmakers GmbH</a>
                </p>
            </div>
        </DialogProvider>
    );
};
