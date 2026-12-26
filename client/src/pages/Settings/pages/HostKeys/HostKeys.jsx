import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { mdiAlertOutline, mdiDeleteOutline, mdiKeyVariant, mdiMagnify } from "@mdi/js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import IconInput from "@/common/components/IconInput";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import RowMenu from "@/common/components/RowMenu";
import { SettingsSection, SettingsListItem } from "@/pages/Settings/components/SettingsLayout.jsx";
import { deleteRequest, getRequest, postRequest } from "@/common/utils/RequestUtil.js";
import { formatDate } from "@/common/utils/formatUtils.js";
import { useToast } from "@/common/contexts";
import "./styles.sass";

export const HostKeys = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const [keys, setKeys] = useState(null);
    const [failed, setFailed] = useState(false);
    const [search, setSearch] = useState("");
    // the key and what to do with it: "accept" or "forget"
    const [pending, setPending] = useState(null);
    const text = (key, values) => t(`settings.hostKeys.${key}`, values);

    const load = useCallback(() => getRequest("host-keys").then(loaded => { setKeys(loaded); setFailed(false); }).catch(() => setFailed(true)), []);
    useEffect(() => { load(); }, [load]);

    const query = search.trim().toLowerCase();
    const shown = (keys || []).filter(key => !query || [key.host, key.fingerprint, key.pendingFingerprint, ...key.servers]
        .some(value => value?.toLowerCase().includes(query)));

    const run = () => {
        const { key, action } = pending;
        return (action === "accept" ? postRequest(`host-keys/${key.id}/accept`) : deleteRequest(`host-keys/${key.id}`)).then(() => {
            sendToast("Success", text(`${action}Done`, { host: key.host }));
            return load();
        }).catch(showError);
    };

    const renderKey = (key) => <SettingsListItem key={key.id} icon={key.pendingFingerprint ? mdiAlertOutline : mdiKeyVariant} title={`${key.host}:${key.port}`}
        badge={key.pendingFingerprint && <span className="settings-status error">{text("changed")}</span>}
        meta={[
            key.servers.length ? text("servers", { names: key.servers.join(", ") }) : text("noServers"),
            <span className="host-key-fingerprint" key="trusted">{text("trusted", { type: key.keyType, fingerprint: key.fingerprint })}</span>,
            key.pendingFingerprint && <span className="host-key-fingerprint changed" key="presented">
                {text("presented", { type: key.pendingKeyType, fingerprint: key.pendingFingerprint, date: formatDate(key.pendingSeenAt) })}</span>,
            text("seen", { first: formatDate(key.firstSeenAt), last: formatDate(key.lastSeenAt) }),
        ]}
        actions={<>
            {key.pendingFingerprint && <Button type="secondary" text={text("accept")} onClick={() => setPending({ key, action: "accept" })} />}
            <RowMenu name={key.host} items={[{ label: text("forget"), icon: mdiDeleteOutline, danger: true, onClick: () => setPending({ key, action: "forget" }) }]} />
        </>} />;

    return <>
        <SettingsSection actions={<div className="settings-search"><IconInput icon={mdiMagnify} type="search" value={search} setValue={setSearch} placeholder={text("search")} aria-label={text("search")} /></div>}>
            {failed ? <LoadFailed text={text("loadFailed")} onRetry={load} />
                : keys === null ? <p className="settings-empty" role="status">{t("common.loading")}</p>
                    : keys.length === 0 ? <ListEmpty title={text("empty")} text={text("emptyHint")} />
                        : shown.length === 0 ? <ListEmpty title={text("noMatch")} />
                            : shown.map(renderKey)}
        </SettingsSection>
        <ActionConfirmDialog open={pending !== null} setOpen={open => !open && setPending(null)} onConfirm={run} danger={pending?.action === "forget"}
            title={text(`${pending?.action ?? "accept"}Title`, { host: pending?.key.host })} text={text(`${pending?.action ?? "accept"}Confirm`)} action={text(pending?.action ?? "accept")} />
    </>;
};
