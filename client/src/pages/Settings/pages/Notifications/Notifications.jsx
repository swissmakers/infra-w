import { useState } from "react";
import { useTranslation } from "react-i18next";
import Button from "@/common/components/Button";
import Checkbox from "@/common/components/Checkbox";
import IconInput from "@/common/components/IconInput";
import LoadFailed from "@/common/components/LoadFailed";
import SaveBar from "@/common/components/SaveBar";
import { useSettingsForm } from "@/common/hooks/useSettingsForm.js";
import { SettingsSection, SettingsRow } from "@/pages/Settings/components/SettingsLayout.jsx";
import { postRequest } from "@/common/utils/RequestUtil.js";
import { useToast } from "@/common/contexts";
import "./styles.sass";

const eventKey = event => event.replace(/[._](\w)/g, (_, letter) => letter.toUpperCase());

export const Notifications = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const text = (key, values) => t(`settings.notifications.${key}`, values);
    const settings = useSettingsForm("settings/notifications", { fields: ["webhookUrl", "webhookEvents"], saved: text("saved"), saveFailed: text("saveFailed") });
    // the stored secret is never sent back, so it is not part of the loaded values
    const [secret, setSecret] = useState("");
    const [removeSecret, setRemoveSecret] = useState(false);

    if (settings.failed) return <LoadFailed text={text("loadFailed")} onRetry={settings.load} />;
    if (!settings.values) return <p className="settings-empty" role="status">{t("common.loading")}</p>;

    const { events, webhookEvents, hasSecret } = settings.values;
    const webhookUrl = settings.values.webhookUrl || "";
    const clearSecret = () => { setSecret(""); setRemoveSecret(false); };
    const form = {
        ...settings,
        dirty: settings.dirty || Boolean(secret) || removeSecret,
        save: () => settings.save({ webhookUrl, ...(secret ? { webhookSecret: secret } : removeSecret ? { webhookSecret: "" } : {}) }).then(done => done && clearSecret()),
        discard: () => { settings.discard(); clearSecret(); },
    };

    const toggleEvent = (event, on) => settings.set("webhookEvents", events.filter(item => item === event ? on : webhookEvents.includes(item)));
    const sendTest = () => postRequest("settings/notifications/test").then(() => sendToast("Success", text("testSent")))
        .catch(error => showError(error, text("testFailed")));

    return <SettingsSection>
        <SettingsRow title={text("url")} description={text("urlDescription")} htmlFor="webhook-url" wide>
            <IconInput id="webhook-url" type="url" value={webhookUrl} placeholder="https://" setValue={value => settings.set("webhookUrl", value.trim())} />
            <Button type="secondary" text={text("sendTest")} title={form.dirty ? text("saveBeforeTest") : undefined} onClick={sendTest} disabled={form.dirty || !webhookUrl} />
        </SettingsRow>
        <SettingsRow title={text("secret")} description={text("secretDescription")} htmlFor="webhook-secret" wide>
            <div className="webhook-secret">
                <IconInput id="webhook-secret" type="password" value={secret} setValue={setSecret} autoComplete="new-password" disabled={removeSecret}
                    placeholder={hasSecret ? t("common.hints.keepStored") : text("secretNone")} />
                {hasSecret && <Checkbox id="webhook-secret-remove" label={text("removeSecret")} checked={removeSecret} onChange={setRemoveSecret} />}
            </div>
        </SettingsRow>
        <SettingsRow title={text("eventsTitle")} stacked>
            <div className="check-list" role="group" aria-label={text("eventsTitle")}>
                {events.map(event => <Checkbox key={event} id={`webhook-event-${event}`} label={text(`events.${eventKey(event)}`)}
                    checked={webhookEvents.includes(event)} onChange={on => toggleEvent(event, on)} />)}
            </div>
        </SettingsRow>
        <SaveBar form={form} />
    </SettingsSection>;
};
