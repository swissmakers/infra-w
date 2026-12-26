import { useCallback, useContext, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { deleteRequest, getRequest } from "@/common/utils/RequestUtil.js";
import ActionConfirmDialog from "@/common/components/ActionConfirmDialog";
import Button from "@/common/components/Button";
import LoadFailed from "@/common/components/LoadFailed";
import { SettingsSection } from "@/pages/Settings/components/SettingsLayout.jsx";
import { DeviceListItem } from "@/pages/Settings/components/DeviceListItem.jsx";
import { UserContext, useToast } from "@/common/contexts";

export const Sessions = () => {
    const { t } = useTranslation();
    const { sendToast, showError } = useToast();
    const [sessions, setSessions] = useState(null);
    const [failed, setFailed] = useState(false);
    const [confirmOthers, setConfirmOthers] = useState(false);
    const { logout: logoutMyself } = useContext(UserContext);
    const text = (key, values) => t(`settings.sessions.${key}`, values);

    const load = useCallback(() => getRequest("sessions/list").then(loaded => { setSessions(loaded); setFailed(false); }).catch(() => setFailed(true)), []);
    useEffect(() => { load(); }, [load]);

    const signOut = sessionId => deleteRequest(`sessions/${sessionId}`).then(load).catch(showError);
    const signOutOthers = () => deleteRequest("sessions/others").then(({ count }) => {
        sendToast("Success", text("othersSignedOut", { count }));
        return load();
    }).catch(showError);

    return <SettingsSection actions={sessions?.length > 1 && <Button type="secondary" text={text("signOutOthers")} onClick={() => setConfirmOthers(true)} />}>
        {failed ? <LoadFailed text={text("loadFailed")} onRetry={load} />
            : sessions === null ? <p className="settings-empty" role="status">{t("common.loading")}</p>
                : sessions.map(session => <DeviceListItem key={session.id} session={session}
                    badge={session.current && <span className="settings-status positive">{text("currentSession")}</span>}
                    actions={<Button type="secondary" text={text("signOut")} onClick={() => session.current ? logoutMyself() : signOut(session.id)} />} />)}
        <ActionConfirmDialog open={confirmOthers} setOpen={setConfirmOthers} onConfirm={signOutOthers}
            title={text("signOutOthersTitle")} text={text("signOutOthersConfirm")} action={text("signOutOthers")} />
    </SettingsSection>;
};
