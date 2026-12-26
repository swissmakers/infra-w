import "./styles.sass";
import { useContext, useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { formatRelative } from "@/common/utils/formatUtils.js";
import Icon from "@mdi/react";
import { mdiPlay, mdiPlus, mdiLanConnect, mdiConnection, mdiFolderOpenOutline, mdiAccountKeyOutline, mdiFormatListBulleted } from "@mdi/js";
import { getRequest } from "@/common/utils/RequestUtil";
import { flattenEntries } from "@/common/utils/inventory.js";
import { ContextMenu, ContextMenuItem, useContextMenu } from "@/common/components/ContextMenu";
import { IdentityMenuItem } from "@/pages/Servers/components/EntryMenuItems/EntryMenuItems.jsx";
import Button from "@/common/components/Button";
import ListEmpty from "@/common/components/ListEmpty";
import LoadFailed from "@/common/components/LoadFailed";
import PageHeader from "@/common/components/PageHeader";
import { UserContext, ServerContext } from "@/common/contexts";

const protocolOf = entry => entry.protocol || entry.config?.protocol || (entry.type?.startsWith("pve-") ? "pve" : "other");
const addressOf = entry => entry.ip || entry.config?.ip || "";
const statusOf = entry => entry.managedDisabled ? "disabled" : ["online", "offline"].includes(entry.status) ? entry.status : "unknown";

export const WelcomePanel = ({ connectToServer, hibernatedSessions = [], resumeSession,
    openSFTP, openDirectConnect, onAddServer, onAddNetbox }) => {
    const { user } = useContext(UserContext);
    const { servers, getServerById } = useContext(ServerContext);
    const { t } = useTranslation();
    const [recentConnections, setRecentConnections] = useState([]);
    const [loading, setLoading] = useState(true);
    const [recentError, setRecentError] = useState(false);
    const [reload, setReload] = useState(0);
    const [now, setNow] = useState(Date.now);
    const [contextItem, setContextItem] = useState(null);
    const contextMenu = useContextMenu();
    const inventory = useMemo(() => flattenEntries(servers), [servers]);
    const statusCounts = inventory.reduce((counts, entry) => ({ ...counts, [statusOf(entry)]: (counts[statusOf(entry)] || 0) + 1 }), {});
    const contextServer = contextItem ? getServerById(contextItem) : null;
    const isAdmin = user?.role === "admin";
    const userId = user?.id;

    // this page is already there behind the sign-in dialog
    useEffect(() => {
        if (!userId) return;
        let cancelled = false;
        getRequest("/entries/recent?limit=8").then(data => {
            if (!cancelled) { setRecentConnections(Array.isArray(data) ? data : []); setRecentError(false); }
        }).catch(() => { if (!cancelled) setRecentError(true); })
            .finally(() => { if (!cancelled) setLoading(false); });
        return () => { cancelled = true; };
    }, [userId, reload]);

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 60000);
        return () => clearInterval(timer);
    }, []);

    const connect = (entry, identityId = entry.identities?.[0]) => {
        const paused = hibernatedSessions.find(session => session.server?.id === entry.id);
        if (paused) resumeSession(paused.id);
        else connectToServer(entry.id, identityId ? { id: identityId } : null);
    };
    const openContext = (event, entryId) => {
        event.preventDefault();
        setContextItem(entryId);
        contextMenu.open(event, { x: event.clientX, y: event.clientY });
    };

    const hostRow = (entry, meta, onClick, key, paused = false) => {
        const protocol = protocolOf(entry);
        const status = statusOf(entry);
        return <button key={key} type="button" className="host-row" onClick={onClick}
            onContextMenu={event => openContext(event, entry.id)} disabled={entry.managedDisabled}
            aria-label={t("workspace.connectHost", { name: entry.name, protocol: protocol.toUpperCase() })}>
            <span className="host-protocol">{protocol.toUpperCase()}</span>
            <span className="host-details"><strong>{entry.name}</strong>
                <span><span>{addressOf(entry) || t("workspace.noAddress")}</span>
                    {entry.osName && <span className="host-os">{entry.osName}</span>}
                    {entry._path?.length > 0 && <span className="host-group">{entry._path.at(-1).name}</span>}
                </span>
            </span>
            <span className={`host-meta${paused ? " paused" : ""}`}>{meta}</span>
            <span className={`host-state ${status}`}><i />{t(`workspace.status.${status}`)}</span>
        </button>;
    };

    const rows = [
        ...hibernatedSessions.map(session => hostRow({ ...session.server, _path: [] },
            <><Icon path={mdiPlay} size={0.6} />{t("servers.contextMenu.resumeSession")}</>, () => resumeSession(session.id), session.id, true)),
        ...recentConnections.map((item, index) => {
            const entry = inventory.find(host => host.id === item.entryId);
            if (!entry || hibernatedSessions.some(session => session.server?.id === entry.id)) return null;
            return hostRow(entry, formatRelative(item.timestamp, now), () => connect(entry), `${item.entryId}-${index}`);
        }).filter(Boolean),
    ];

    const retry = () => {
        setLoading(true);
        setReload(value => value + 1);
    };

    // the sign-in dialog covers the page
    if (!user) return null;

    if (servers !== null && inventory.length === 0) return <div className="welcome-panel page-document">
        <PageHeader title={t("workspace.recentConnections")} />
        <ListEmpty title={t("workspace.noServers")} text={t("workspace.noServersHint")}>
            <Button icon={mdiPlus} text={t("workspace.addServer")} onClick={onAddServer} />
            {isAdmin && <Button type="secondary" icon={mdiLanConnect} text={t("common.addName", { name: "NetBox" })} onClick={onAddNetbox} />}
        </ListEmpty>
    </div>;

    const counts = <span className="start-counts">
        {t("workspace.serverCount", { count: inventory.length })}
        {["online", "offline", "unknown", "disabled"].filter(status => statusCounts[status]).map(status =>
            <span key={status} className={`host-state ${status}`}><i />{t(`workspace.counts.${status}`, { count: statusCounts[status] })}</span>)}
    </span>;

    return <div className="welcome-panel page-document">
        <PageHeader title={t("workspace.recentConnections")} subtitle={servers && counts} />

        {recentError ? <LoadFailed text={t("workspace.historyError")} onRetry={retry} />
            : loading && <p className="start-note" role="status">{t("common.loading")}</p>}
        {rows.length > 0 ? <div className="host-rows">{rows}</div>
            : !loading && !recentError && <p className="start-note">{t("workspace.noHistory")}</p>}
        <p className="start-hint">{t("workspace.connectHint")}</p>
        <button type="button" className="browse-inventory" onClick={() => window.dispatchEvent(new CustomEvent("toggleServerList"))}>
            <Icon path={mdiFormatListBulleted} size={0.75} />{t("workspace.allServers")}
        </button>

        <ContextMenu isOpen={contextMenu.isOpen} position={contextMenu.position} onClose={contextMenu.close} trigger={contextMenu.triggerRef}>
            {contextServer && <>
                <IdentityMenuItem icon={mdiConnection} label={t("servers.contextMenu.connect")} identityIds={contextServer.identities}
                    onSelect={identityId => connect(contextServer, identityId)} />
                {protocolOf(contextServer) === "ssh" && openSFTP && <IdentityMenuItem icon={mdiFolderOpenOutline} label={t("servers.contextMenu.fileManager")}
                    identityIds={contextServer.identities} onSelect={identityId => openSFTP(contextServer.id, identityId ? { id: identityId } : null)} />}
                {openDirectConnect && <ContextMenuItem icon={mdiAccountKeyOutline} label={t("servers.contextMenu.connectAs")}
                    onClick={() => openDirectConnect(contextServer)} />}
            </>}
        </ContextMenu>
    </div>;
};
