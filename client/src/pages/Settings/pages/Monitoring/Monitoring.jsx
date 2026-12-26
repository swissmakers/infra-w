import { useTranslation } from "react-i18next";
import LoadFailed from "@/common/components/LoadFailed";
import NumberInput from "@/common/components/NumberInput";
import SaveBar from "@/common/components/SaveBar";
import ToggleSwitch from "@/common/components/ToggleSwitch";
import { useSettingsForm } from "@/common/hooks/useSettingsForm.js";
import { SettingsSection, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";

export const Monitoring = () => {
    const { t } = useTranslation();
    const text = key => t(`settings.monitoring.${key}`);
    const form = useSettingsForm("status-checker/settings/global", {
        fields: ["statusCheckerEnabled", "statusInterval"], saved: text("saved"), saveFailed: text("saveFailed"),
    });

    if (form.failed) return <LoadFailed text={text("loadFailed")} onRetry={form.load} />;
    if (!form.values) return <p className="settings-empty" role="status">{t("common.loading")}</p>;

    return <SettingsSection>
        <SettingsRow title={text("enabled")} description={text("enabledDescription")} htmlFor="status-checker">
            <ToggleSwitch id="status-checker" checked={form.values.statusCheckerEnabled} onChange={value => form.set("statusCheckerEnabled", value)} />
        </SettingsRow>
        {form.values.statusCheckerEnabled && <SettingsRow title={text("interval")} description={text("intervalDescription")} htmlFor="status-interval">
            <NumberInput id="status-interval" min={10} max={300} value={form.values.statusInterval} onChange={value => form.set("statusInterval", value)} />
            <span className="settings-unit">{text("seconds")}</span>
        </SettingsRow>}
        <SaveBar form={form} />
    </SettingsSection>;
};
