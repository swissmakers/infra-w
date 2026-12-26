import { useTranslation } from "react-i18next";
import { mdiClose, mdiPlus } from "@mdi/js";
import { DialogRow } from "@/common/components/Dialog";
import Button from "@/common/components/Button";
import FormField from "@/common/components/FormField";
import IconInput from "@/common/components/IconInput";
import SelectBox from "@/common/components/SelectBox";
import ToggleSwitch from "@/common/components/ToggleSwitch";
import { protocolPort } from "@/common/utils/protocols.js";
import { MATCH_TYPES, newRule } from "../utils/integrationForm.js";

const PROTOCOL_OPTIONS = ["ssh", "rdp", "vnc"].map(value => ({ value, label: value.toUpperCase() }));
const TARGET_TYPES = ["any", "device", "vm"];
const FILTERS = [["deviceRoles", "includeDeviceRoles", "excludeDeviceRoles"], ["vmRoles", "includeVmRoles", "excludeVmRoles"], ["tags", "includeTags", "excludeTags"]];

export const NetboxConnectionPage = ({ form, set, text }) => {
    const { t } = useTranslation();
    return <>
        <DialogRow label={t("common.labels.name")} htmlFor="integration-name">
            <IconInput id="integration-name" value={form.name} setValue={name => set({ name })} autoComplete="off" />
        </DialogRow>
        <DialogRow label={text("address")} htmlFor="integration-url">
            <IconInput id="integration-url" type="url" value={form.apiUrl} setValue={apiUrl => set({ apiUrl: apiUrl.trim() })} placeholder="https://netbox.example.com" />
        </DialogRow>
        <DialogRow label={text("apiToken")} hint={text("apiTokenHint")} htmlFor="integration-token">
            <IconInput id="integration-token" type="password" value={form.apiToken} setValue={apiToken => set({ apiToken })} autoComplete="new-password" />
        </DialogRow>
        <DialogRow layout="toggle" label={text("verifyTls")} hint={text("verifyTlsHint")} htmlFor="integration-tls">
            <ToggleSwitch id="integration-tls" checked={form.verifyTls} onChange={verifyTls => set({ verifyTls })} />
        </DialogRow>
        <DialogRow label={text("syncEvery")} htmlFor="integration-interval">
            <div className="short"><IconInput id="integration-interval" inputMode="numeric" value={form.syncIntervalMinutes} setValue={syncIntervalMinutes => set({ syncIntervalMinutes })} /></div>
            <span className="unit">{t("common.units.minutes")}</span>
        </DialogRow>
    </>;
};

export const NetboxFilterPage = ({ form, set, text }) => <>
    <p className="integration-lead">{text("filterHint")}</p>
    {FILTERS.map(([label, only, skip]) => <DialogRow layout="wide" key={label} label={text(label)}>
        {[[only, "only"], [skip, "skip"]].map(([key, caption]) => <FormField key={key} label={text(caption)} htmlFor={`integration-${key}`}>
            <IconInput id={`integration-${key}`} value={form[key]} setValue={value => set({ [key]: value })} />
        </FormField>)}
    </DialogRow>)}
</>;

export const NetboxProtocolPage = ({ form, set, text }) => {
    const { t } = useTranslation();
    const change = (index, changes) => set({ rules: form.rules.map((rule, position) => position === index ? { ...rule, ...changes } : rule) });
    const port = protocol => String(protocolPort(protocol));

    const ruleInput = (index, key, label) => <IconInput aria-label={text(label)} placeholder={text(label)} value={form.rules[index][key]} setValue={value => change(index, { [key]: value })} />;

    return <>
        <DialogRow label={text("defaultProtocol")} hint={text("defaultProtocolHint")} htmlFor="integration-protocol">
            <SelectBox id="integration-protocol" options={PROTOCOL_OPTIONS} selected={form.defaultProtocol}
                setSelected={defaultProtocol => set({ defaultProtocol, defaultPort: port(defaultProtocol) })} />
            <div className="short"><IconInput inputMode="numeric" aria-label={t("common.labels.port")} value={form.defaultPort} setValue={defaultPort => set({ defaultPort })} /></div>
        </DialogRow>
        <DialogRow layout="wide" label={text("rules")} hint={text("rulesHint")}>
            <div className="integration-rules">
                {form.rules.map((rule, index) => <div className="integration-rule" key={rule.id}>
                    <SelectBox selected={rule.targetType} setSelected={targetType => change(index, { targetType })}
                        options={TARGET_TYPES.map(value => ({ value, label: text(`targetTypes.${value}`) }))} />
                    <SelectBox selected={rule.matchType} setSelected={matchType => change(index, { matchType })}
                        options={MATCH_TYPES.map(value => ({ value, label: text(`matchTypes.${value}`) }))} />
                    <div className="integration-rule-value">
                        {rule.matchType === "customField"
                            ? <>{ruleInput(index, "customFieldKey", "fieldName")}{ruleInput(index, "customFieldValue", "ruleValue")}</>
                            : ruleInput(index, "matchValue", "ruleValue")}
                    </div>
                    <SelectBox options={PROTOCOL_OPTIONS} selected={rule.protocol} setSelected={protocol => change(index, { protocol, port: port(protocol) })} />
                    <IconInput inputMode="numeric" aria-label={t("common.labels.port")} value={rule.port} setValue={value => change(index, { port: value })} />
                    <Button icon={mdiClose} title={text("removeRule", { number: index + 1 })} aria-label={text("removeRule", { number: index + 1 })}
                        onClick={() => set({ rules: form.rules.filter((_, position) => position !== index) })} />
                </div>)}
                <Button type="secondary" icon={mdiPlus} text={text("addRule")} onClick={() => set({ rules: [...form.rules, newRule()] })} />
            </div>
        </DialogRow>
    </>;
};
