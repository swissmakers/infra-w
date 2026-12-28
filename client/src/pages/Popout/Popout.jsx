import { useEffect, useState, useContext } from "react";
import { useParams } from "react-router-dom";
import { getRequest } from "@/common/utils/RequestUtil";
import { StandaloneSession, StandaloneMessage } from "@/common/components/StandaloneSession";
import { mdiAlertCircle } from "@mdi/js";
import Loading from "@/common/components/Loading";
import Button from "@/common/components/Button";
import { useTranslation } from "react-i18next";
import { UserContext } from "@/common/contexts";
import { createPopoutChannel } from "@/common/utils/popoutChannel.js";

const channel = createPopoutChannel();
const RETRY_DELAY = 2000;

export const Popout = () => {
    const { sessionId } = useParams();
    const { user } = useContext(UserContext);
    const [session, setSession] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [interrupted, setInterrupted] = useState(false);
    const [connection, setConnection] = useState(0);
    const { t } = useTranslation();

    useEffect(() => {
        if (!sessionId || !user) return;
        getRequest(`/connections/${sessionId}`)
            .then(data => { setSession(data); if (data.server?.name) document.title = `${data.server.name} – INFRA-W`; })
            .catch(setError)
            .finally(() => setLoading(false));
    }, [sessionId, user]);

    useEffect(() => {
        const cleanup = () => channel?.postMessage({ type: "popout_closed", sessionId });
        window.addEventListener("beforeunload", cleanup);
        return () => window.removeEventListener("beforeunload", cleanup);
    }, [sessionId]);

    useEffect(() => {
        if (!channel) return;
        const handler = ({ data }) => data.type === "force_close" && window.close();
        channel.addEventListener("message", handler);
        return () => channel.removeEventListener("message", handler);
    }, []);

    useEffect(() => {
        if (!interrupted) return;
        let timer;
        const retryLater = () => {
            timer = setTimeout(() => getRequest(`/connections/${sessionId}`).then(() => {
                setConnection(count => count + 1);
                setInterrupted(false);
            }).catch(requestError => {
                if (requestError.status !== 404) return retryLater();
                setError(requestError);
                setSession(null);
            }), RETRY_DELAY);
        };
        retryLater();
        return () => clearTimeout(timer);
    }, [interrupted, sessionId]);

    const handleDisconnect = (id, { interrupted: networkFailed } = {}) => networkFailed ? setInterrupted(true) : window.close();

    if (loading) return <Loading />;
    if (!session) return (
        <StandaloneMessage icon={mdiAlertCircle} title={t(error?.status === 404 ? "share.sessionEnded.title" : "common.errorPage.errorTitle")}
            text={error?.status === 404 ? t("servers.messages.sessionGone") : error?.message || t("common.errorPage.errorText")}>
            <Button text={t("common.actions.close")} onClick={() => window.close()} />
        </StandaloneMessage>
    );

    return <StandaloneSession key={connection} session={session} onDisconnect={handleDisconnect} notice={interrupted && t("servers.messages.connectionInterrupted")} />;
};
