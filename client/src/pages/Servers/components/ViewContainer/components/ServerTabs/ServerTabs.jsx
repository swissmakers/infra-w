import { useRef, useState, useEffect, useCallback } from "react";
import { useTranslation } from "react-i18next";
import Icon from "@mdi/react";
import { mdiClose, mdiViewSplitVertical, mdiChevronLeft, mdiChevronRight, mdiPause, mdiOpenInNew, mdiShareVariant, mdiLinkVariant, mdiPencil, mdiEye, mdiCloseCircle, mdiContentDuplicate, mdiFolderOpen, mdiClockOutline } from "@mdi/js";
import { useDrag, useDrop } from "react-dnd";
import Button from "@/common/components/Button";
import TerminalActionsMenu from "../TerminalActionsMenu";
import { ContextMenu, ContextMenuItem, ContextMenuSeparator, useContextMenu } from "@/common/components/ContextMenu";
import { postRequest, deleteRequest, patchRequest } from "@/common/utils/RequestUtil";
import { getIconPath } from "@/common/utils/iconUtils.js";
import { copyText } from "@/common/utils/clipboard.js";
import { formatShortDateTime } from "@/common/utils/formatUtils.js";
import "./styles.sass";
import { useActiveSessions, useToast } from "@/common/contexts";

const SHARE_HOURS = [1, 8, 24];

const DraggableTab = ({
    session,
    server,
    activeSessionId,
    setActiveSessionId,
    closeSession,
    hibernateSession,
    duplicateSession,
    onOpenFileManager,
    index,
    moveTab,
    progress = 0,
}) => {
    const contextMenu = useContextMenu();
    const { popOutSession } = useActiveSessions();
    const { sendToast, showError } = useToast();
    const { t } = useTranslation();

    const canPopOut = !session.scriptId && session.type !== "sftp";
    const canShare = canPopOut;
    const isSharing = !!session.shareId;
    const canOpenFileManager = server?.protocol === "ssh" && session.type !== "sftp" && !session.scriptId;

    const shareAction = useCallback(async (action, successKey) => {
        try {
            const values = await action();
            sendToast("Success", t(successKey, values));
        } catch (error) {
            showError(error, t("common.errors.generalError"));
        }
    }, [sendToast, showError, t]);

    const copyShareLink = shareId => copyText(`${window.location.origin}/share/${shareId}`);

    // the organization may cap the lifetime, so the toast shows the real expiry
    const handleShare = useCallback((writable, hours) => shareAction(async () => {
        const { shareId, expiresAt } = await postRequest(`connections/${session.id}/share`, { writable, hours });
        await copyShareLink(shareId);
        return { time: formatShortDateTime(expiresAt) };
    }, writable ? "servers.tabs.messages.sharedWritable" : "servers.tabs.messages.sharedReadOnly"), [session.id, shareAction]);
    const shareDurations = writable => SHARE_HOURS.map(hours => <ContextMenuItem key={hours} icon={mdiClockOutline}
        label={t("servers.tabs.contextMenu.forHours", { count: hours })} onClick={() => handleShare(writable, hours)} />);

    const handleStopSharing = useCallback(() => shareAction(() => deleteRequest(`connections/${session.id}/share`),
        "servers.tabs.messages.sharingStopped"), [session.id, shareAction]);

    const handleCopyLink = useCallback(() => shareAction(() => copyShareLink(session.shareId),
        "servers.tabs.messages.linkCopied"), [session.shareId, shareAction]);

    const handlePermissionChange = useCallback(writable => shareAction(() => patchRequest(`connections/${session.id}/share`, { writable }),
        writable ? "servers.tabs.messages.nowWritable" : "servers.tabs.messages.nowReadOnly"), [session.id, shareAction]);

    const [{ isDragging }, drag] = useDrag({
        type: "TAB",
        item: { index, sessionId: session.id },
        collect: (monitor) => ({ isDragging: monitor.isDragging() }),
    });

    const [{ isOver }, drop] = useDrop({
        accept: "TAB",
        drop: (draggedItem) => {
            if (draggedItem.index !== index) moveTab(draggedItem.index, index);
        },
        collect: (monitor) => ({ isOver: monitor.isOver() }),
    });

    const radius = 10;
    const circumference = 2 * Math.PI * radius;
    const offset = circumference - (progress / 100) * circumference;
    const showProgress = progress > 0 && progress < 100;

    const handleContextMenu = (e) => {
        e.preventDefault();
        e.stopPropagation();
        contextMenu.open(e, { x: e.clientX, y: e.clientY });
    };

    const handleAuxClick = (e) => {
        if (e.button === 1) {
            e.preventDefault();
            e.stopPropagation();
            closeSession(session.id);
        }
    };

    return (
        <>
            <div ref={(node) => drag(drop(node))} onClick={() => setActiveSessionId(session.id)}
                onContextMenu={handleContextMenu}
                onAuxClick={handleAuxClick}
                className={`server-tab ${session.id === activeSessionId ? "server-tab-active" : ""} ${isDragging ? "dragging" : ""} ${isOver ? "drop-target" : ""}`}
                style={{ opacity: isDragging ? 0.5 : 1 }}>
                <div className={`progress-circle ${!showProgress ? "no-progress" : ""}`}>
                    {showProgress && (
                        <svg width="24" height="24" viewBox="0 0 24 24">
                            <circle
                                cx="12"
                                cy="12"
                                r={radius}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="1.5"
                                className="progress-bg"
                            />
                            <circle
                                cx="12"
                                cy="12"
                                r={radius}
                                fill="none"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeDasharray={circumference}
                                strokeDashoffset={offset}
                                strokeLinecap="round"
                                className="progress-bar"
                                transform="rotate(-90 12 12)"
                            />
                        </svg>
                    )}
                    <Icon path={getIconPath(server.icon)} className="progress-icon" />
                </div>
                <h2>{session.type === "sftp" ? `${server?.name} · ${t("servers.contextMenu.fileManager")}` : server?.name}</h2>
                <div className="tab-actions">
                    <Button icon={mdiClose} title={t("servers.tabs.contextMenu.disconnect")} aria-label={t("servers.tabs.contextMenu.disconnect")} onClick={(e) => {
                        e.stopPropagation();
                        closeSession(session.id);
                    }} />
                </div>
            </div>
            <ContextMenu
                isOpen={contextMenu.isOpen}
                position={contextMenu.position}
                onClose={contextMenu.close}
                trigger={contextMenu.triggerRef}
            >
                {canPopOut && (
                    <>
                        <ContextMenuItem
                            icon={mdiOpenInNew}
                            label={t("servers.tabs.contextMenu.popOut")}
                            onClick={() => popOutSession(session.id)}
                        />
                        <ContextMenuSeparator />
                    </>
                )}
                {canShare && !isSharing && (
                    <>
                        <ContextMenuItem icon={mdiEye} label={t("servers.tabs.contextMenu.shareReadOnly")}>{shareDurations(false)}</ContextMenuItem>
                        <ContextMenuItem icon={mdiPencil} label={t("servers.tabs.contextMenu.shareWritable")}>{shareDurations(true)}</ContextMenuItem>
                    </>
                )}
                {canShare && isSharing && (
                    <>
                        <ContextMenuItem icon={mdiLinkVariant} label={t("servers.tabs.contextMenu.copyShareLink")} onClick={handleCopyLink} />
                        {session.shareExpiresAt && <ContextMenuItem icon={mdiClockOutline} disabled
                            label={t("servers.tabs.contextMenu.linkValidUntil", { time: formatShortDateTime(session.shareExpiresAt) })} />}
                        <ContextMenuItem icon={mdiShareVariant} label={t("servers.tabs.contextMenu.changePermissions")}>
                            <ContextMenuItem icon={mdiEye} label={t("servers.tabs.contextMenu.readOnly")} onClick={() => handlePermissionChange(false)} disabled={!session.shareWritable} />
                            <ContextMenuItem icon={mdiPencil} label={t("servers.tabs.contextMenu.readWrite")} onClick={() => handlePermissionChange(true)} disabled={session.shareWritable} />
                        </ContextMenuItem>
                        <ContextMenuItem icon={mdiCloseCircle} label={t("servers.tabs.contextMenu.stopSharing")} onClick={handleStopSharing} danger />
                        <ContextMenuSeparator />
                    </>
                )}
                <ContextMenuItem
                    icon={mdiContentDuplicate}
                    label={t("servers.contextMenu.duplicate")}
                    onClick={() => duplicateSession(session.id)}
                />
                {canOpenFileManager && (
                    <ContextMenuItem
                        icon={mdiFolderOpen}
                        label={t("servers.contextMenu.fileManager")}
                        onClick={() => onOpenFileManager?.(session.id)}
                    />
                )}
                <ContextMenuItem
                    icon={mdiPause}
                    label={t("servers.tabs.contextMenu.pause")}
                    onClick={() => hibernateSession(session.id)}
                />
                <ContextMenuItem
                    icon={mdiClose}
                    label={t("servers.tabs.contextMenu.disconnect")}
                    onClick={() => closeSession(session.id)}
                    danger
                />
            </ContextMenu>
        </>
    );
};

export const ServerTabs = ({
    activeSessions,
    setActiveSessionId,
    activeSessionId,
    closeSession,
    hibernateSession,
    duplicateSession,
    layoutMode,
    onToggleSplit,
    orderRef,
    onTabOrderChange,
    onBroadcastToggle,
    onSnippetSelected,
    broadcastEnabled,
    onKeyboardShortcut,
    hasGuacamole,
    sessionProgress = {},
    fullscreenEnabled,
    onFullscreenToggle,
    onOpenFileManager,
}) => {
    const { t } = useTranslation();

    const tabsRef = useRef(null);

    const [tabOrder, setTabOrder] = useState([]);
    const [showLeftArrow, setShowLeftArrow] = useState(false);
    const [showRightArrow, setShowRightArrow] = useState(false);
    const notifiedOrderRef = useRef(tabOrder);

    const activeSession = activeSessions.find(session => session.id === activeSessionId);

    const currentSessionIds = activeSessions.map(session => session.id);
    const sessionsChanged = currentSessionIds.length !== tabOrder.length ||
        currentSessionIds.some(id => !tabOrder.includes(id)) ||
        tabOrder.some(id => !currentSessionIds.includes(id));

    if (sessionsChanged) {
        const newOrder = [];

        tabOrder.forEach(sessionId => {
            if (currentSessionIds.includes(sessionId)) newOrder.push(sessionId);
        });

        currentSessionIds.forEach(sessionId => {
            if (!newOrder.includes(sessionId)) newOrder.push(sessionId);
        });

        setTabOrder(newOrder);
    }

    useEffect(() => {
        if (notifiedOrderRef.current === tabOrder) return;
        notifiedOrderRef.current = tabOrder;
        if (orderRef) orderRef.current = tabOrder;
        if (onTabOrderChange) onTabOrderChange(tabOrder);
    }, [tabOrder, orderRef, onTabOrderChange]);

    const checkScrollPosition = () => {
        if (!tabsRef.current) return;

        const { scrollLeft, scrollWidth, clientWidth } = tabsRef.current;
        setShowLeftArrow(scrollLeft > 0);
        setShowRightArrow(scrollLeft < scrollWidth - clientWidth - 1);
    };

    useEffect(() => {
        checkScrollPosition();
        const handleResize = () => checkScrollPosition();
        window.addEventListener('resize', handleResize);
        return () => window.removeEventListener('resize', handleResize);
    }, [activeSessions, tabOrder]);

    const handleWheel = (e) => {
        e.preventDefault();

        if (tabsRef.current) {
            tabsRef.current.scrollLeft += e.deltaY;
            checkScrollPosition();
        }
    };

    const scrollTabs = (direction) => {
        if (!tabsRef.current) return;

        const scrollAmount = 200;
        const targetScroll = tabsRef.current.scrollLeft + (direction === 'left' ? -scrollAmount : scrollAmount);

        tabsRef.current.scrollTo({
            left: targetScroll,
            behavior: 'smooth'
        });

        setTimeout(checkScrollPosition, 300);
    };

    const moveTab = (fromIndex, toIndex) => {
        if (fromIndex === toIndex) return;
        if (fromIndex < 0 || fromIndex >= tabOrder.length || toIndex < 0 || toIndex >= tabOrder.length) return;

        const newOrder = [...tabOrder];
        const [removed] = newOrder.splice(fromIndex, 1);
        newOrder.splice(toIndex, 0, removed);

        setTabOrder(newOrder);

        notifiedOrderRef.current = newOrder;
        if (orderRef) orderRef.current = newOrder;
        if (onTabOrderChange) onTabOrderChange(newOrder);
    };

    const orderedSessions = tabOrder.map(sessionId => activeSessions.find(session => session.id === sessionId)).filter(Boolean);

    return (
        <div className="server-tabs">
            <div className="layout-controls">
                <TerminalActionsMenu
                    layoutMode={layoutMode}
                    onBroadcastToggle={onBroadcastToggle}
                    onSnippetSelected={onSnippetSelected}
                    broadcastEnabled={broadcastEnabled}
                    onKeyboardShortcut={onKeyboardShortcut}
                    hasGuacamole={hasGuacamole}
                    fullscreenEnabled={fullscreenEnabled}
                    onFullscreenToggle={onFullscreenToggle}
                    activeSession={activeSession}
                />
                <Button icon={mdiViewSplitVertical} className="split-view" aria-pressed={layoutMode !== "single"}
                    title={t(layoutMode === "single" ? "servers.tabs.splitView.enable" : "servers.tabs.splitView.disable")}
                    aria-label={t("servers.tabs.splitView.enable")} onClick={onToggleSplit} />
            </div>
            <div className="tabs-container">
                {showLeftArrow && (
                    <div className="scroll-indicator left" onClick={() => scrollTabs('left')}>
                        <Icon path={mdiChevronLeft} />
                    </div>
                )}
                <div className="tabs" ref={tabsRef} onWheel={handleWheel} onScroll={checkScrollPosition}>
                    {orderedSessions.map((session, index) => {
                        return (
                            <DraggableTab key={session.id} session={session} server={session.server} index={index} moveTab={moveTab}
                                activeSessionId={activeSessionId} setActiveSessionId={setActiveSessionId}
                                closeSession={closeSession} hibernateSession={hibernateSession} duplicateSession={duplicateSession}
                                onOpenFileManager={onOpenFileManager}
                                progress={sessionProgress[session.id] || 0} />
                        );
                    })}
                </div>
                {showRightArrow && (
                    <div className="scroll-indicator right" onClick={() => scrollTabs('right')}>
                        <Icon path={mdiChevronRight} />
                    </div>
                )}
            </div>
        </div>
    );
};