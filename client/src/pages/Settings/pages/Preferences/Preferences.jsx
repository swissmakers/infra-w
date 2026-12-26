import { useContext, useState } from "react";
import { useTranslation } from "react-i18next";
import { patchRequest } from "@/common/utils/RequestUtil.js";
import SelectBox from "@/common/components/SelectBox";
import i18n, { languages } from "@/i18n.js";
import { SettingsSection, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { UserContext, usePreferences, useToast } from "@/common/contexts";

export const Preferences = () => {
    const { t } = useTranslation();
    const { user, login } = useContext(UserContext);
    const { showError } = useToast();
    const { themeMode, setTheme, language, setLanguage } = usePreferences();
    const [sessionSync, setSessionSync] = useState(user?.sessionSync || "same_browser");

    const changeSessionSync = mode => {
        const previous = sessionSync;
        setSessionSync(mode);
        patchRequest("accounts/session-sync", { sessionSync: mode }).then(() => login()).catch((error) => {
            setSessionSync(previous);
            showError(error);
        });
    };

    return <SettingsSection>
        <SettingsRow title={t("settings.preferences.themeLabel")} description={t("settings.preferences.appearanceDescription")}>
            <SelectBox selected={themeMode} setSelected={setTheme} options={["light", "dark", "auto", "oled"].map(value =>
                ({ value, label: t(`settings.preferences.themes.${value}`) }))} />
        </SettingsRow>
        <SettingsRow title={t("settings.preferences.language")}>
            <SelectBox options={languages.map(lang => ({ label: lang.name, value: lang.code }))}
                selected={language || i18n.language || "en"} setSelected={setLanguage} />
        </SettingsRow>
        <SettingsRow title={t("settings.preferences.sessionSynchronization")} description={t(`settings.preferences.sessionSyncHints.${sessionSync}`)}>
            <SelectBox selected={sessionSync} setSelected={changeSessionSync} options={["across_devices", "same_browser", "same_tab"].map(value =>
                ({ value, label: t(`settings.preferences.sessionSyncModes.${value}`) }))} />
        </SettingsRow>
    </SettingsSection>;
};
