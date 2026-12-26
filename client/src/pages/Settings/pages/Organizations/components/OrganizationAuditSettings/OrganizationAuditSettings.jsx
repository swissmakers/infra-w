import { useTranslation } from "react-i18next";
import LoadFailed from "@/common/components/LoadFailed";
import NumberInput from "@/common/components/NumberInput";
import SaveBar from "@/common/components/SaveBar";
import ToggleSwitch from "@/common/components/ToggleSwitch";
import { useSettingsForm } from "@/common/hooks/useSettingsForm.js";
import { SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import "./styles.sass";

const ACTIVITY_TOGGLES = ["enableFileOperationAudit", "enableServerConnectionAudit", "enableIdentityManagementAudit",
    "enableIdentityCredentialsAccessAudit", "enableServerManagementAudit", "enableFolderManagementAudit", "enableScriptExecutionAudit"];

const FIELDS = ["enableSessionRecording", "recordingRetentionDays", "allowSessionSharing", "allowWritableSharing", "shareMaxHours",
    "requireConnectionReason", "allowMemberPastePassword", ...ACTIVITY_TOGGLES];

export const OrganizationAuditSettings = ({ organizationId }) => {
    const { t } = useTranslation();
    const text = key => t(`settings.organizations.audit.${key}`);
    const fieldId = key => `${key}-${organizationId}`;
    const form = useSettingsForm(`audit/organizations/${organizationId}/settings`, { fields: FIELDS, saved: text("saved"), saveFailed: text("saveFailed") });
    const settings = form.values;

    if (form.failed) return <LoadFailed text={text("loadFailed")} onRetry={form.load} />;
    if (!settings) return <p className="settings-empty" role="status">{t("common.loading")}</p>;

    const toggleRow = (key, checked = settings[key], disabled = false) => (
        <SettingsRow key={key} title={text(`${key}.title`)} description={text(`${key}.description`)} htmlFor={fieldId(key)}>
            <ToggleSwitch id={fieldId(key)} checked={checked} disabled={disabled} onChange={value => form.set(key, value)} />
        </SettingsRow>
    );

    const numberRow = (key, unit, min, max, disabled) => (
        <SettingsRow title={text(`${key}.title`)} description={text(`${key}.description`)} htmlFor={fieldId(key)}>
            <NumberInput id={fieldId(key)} min={min} max={max} value={settings[key]} disabled={disabled} onChange={value => form.set(key, value)} />
            <span className="settings-unit">{t(`common.units.${unit}`)}</span>
        </SettingsRow>
    );

    const group = (key, rows) => (
        <div className="audit-group">
            <h3>{text(`groups.${key}.title`)}</h3>
            <p>{text(`groups.${key}.description`, { defaultValue: "" })}</p>
            {rows}
        </div>
    );

    return (
        <div className="organization-audit-settings">
            {group("recording", <>
                {toggleRow("enableSessionRecording", settings.enableSessionRecording === true)}
                {numberRow("recordingRetentionDays", "days", 1, 365, settings.enableSessionRecording !== true)}
            </>)}
            {group("sharing", <>
                {toggleRow("allowSessionSharing")}
                {toggleRow("allowWritableSharing", settings.allowWritableSharing, !settings.allowSessionSharing)}
                {numberRow("shareMaxHours", "hours", 1, 168, !settings.allowSessionSharing)}
            </>)}
            {group("connection", <>
                {toggleRow("requireConnectionReason")}
                {toggleRow("allowMemberPastePassword")}
            </>)}
            {group("activity", ACTIVITY_TOGGLES.map(key => toggleRow(key)))}

            <SaveBar form={form} />
        </div>
    );
};
