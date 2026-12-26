import { useState, useEffect } from "react";
import { mdiMenu, mdiBroadcast, mdiKeyboardOutline, mdiFullscreen, mdiFullscreenExit, mdiCodeBraces } from "@mdi/js";
import Button from "@/common/components/Button";
import { ContextMenu, ContextMenuItem, useContextMenu } from "@/common/components/ContextMenu";
import SnippetsMenu from "../../renderer/components/SnippetsMenu";
import KeyboardShortcutsMenu from "./components/KeyboardShortcutsMenu";
import { useTranslation } from "react-i18next";
import { useKeymaps } from "@/common/contexts";
import { matchesKeybind } from "@/common/utils/keybinds.js";

export const TerminalActionsMenu = ({ layoutMode, onBroadcastToggle, onSnippetSelected, broadcastEnabled, onKeyboardShortcut, hasGuacamole, fullscreenEnabled, onFullscreenToggle, activeSession }) => {
    const menu = useContextMenu();
    const [showSnippets, setShowSnippets] = useState(false);
    const [showKeyboardShortcuts, setShowKeyboardShortcuts] = useState(false);
    const { getParsedKeybind } = useKeymaps();
    const { t } = useTranslation();

    useEffect(() => {
        const handleKeyPress = (event) => {
            const snippetsKeybind = getParsedKeybind("snippets");
            if (snippetsKeybind && matchesKeybind(event, snippetsKeybind)) {
                event.preventDefault();
                setShowSnippets(true);
                return;
            }

            if (hasGuacamole) {
                const keyboardShortcutsKeybind = getParsedKeybind("keyboard-shortcuts");
                if (keyboardShortcutsKeybind && matchesKeybind(event, keyboardShortcutsKeybind)) {
                    event.preventDefault();
                    setShowKeyboardShortcuts(true);
                    return;
                }
            }

            const fullscreenKeybind = getParsedKeybind("fullscreen");
            if (fullscreenKeybind && matchesKeybind(event, fullscreenKeybind)) {
                event.preventDefault();
                onFullscreenToggle?.();
                return;
            }
        };

        const handleSnippetsShortcut = () => setShowSnippets(true);
        const handleKeyboardShortcutsShortcut = () => {
            if (hasGuacamole) {
                setShowKeyboardShortcuts(true);
            }
        };

        document.addEventListener("keydown", handleKeyPress);
        window.addEventListener('terminal-snippets-shortcut', handleSnippetsShortcut);
        window.addEventListener('terminal-keyboard-shortcuts-shortcut', handleKeyboardShortcutsShortcut);

        return () => {
            document.removeEventListener("keydown", handleKeyPress);
            window.removeEventListener('terminal-snippets-shortcut', handleSnippetsShortcut);
            window.removeEventListener('terminal-keyboard-shortcuts-shortcut', handleKeyboardShortcutsShortcut);
        };
    }, [getParsedKeybind, hasGuacamole, onFullscreenToggle]);

    const handleSnippetSelect = (command) => {
        setShowSnippets(false);
        setTimeout(() => onSnippetSelected?.(command), 50);
    };

    return (
        <>
            <Button icon={mdiMenu} title={t("servers.terminalActions.menuTitle")} aria-label={t("servers.terminalActions.menuTitle")}
                aria-haspopup="menu" aria-expanded={menu.isOpen} onClick={menu.toggle} />
            <ContextMenu isOpen={menu.isOpen} position={menu.position} onClose={menu.close} trigger={menu.triggerRef}>
                <ContextMenuItem icon={mdiCodeBraces} label={t("common.sidebar.snippets")} onClick={() => setShowSnippets(true)} />
                {hasGuacamole && <ContextMenuItem icon={mdiKeyboardOutline} label={t("servers.terminalActions.keyboardShortcuts")} onClick={() => setShowKeyboardShortcuts(true)} />}
                {layoutMode !== "single" && <ContextMenuItem icon={mdiBroadcast} onClick={onBroadcastToggle}
                    label={t(broadcastEnabled ? "servers.terminalActions.stopBroadcasting" : "servers.terminalActions.broadcasting")} />}
                <ContextMenuItem icon={fullscreenEnabled ? mdiFullscreenExit : mdiFullscreen} onClick={onFullscreenToggle}
                    label={t(fullscreenEnabled ? "servers.terminalActions.exitFullScreen" : "servers.terminalActions.fullScreen")} />
            </ContextMenu>

            <SnippetsMenu 
                visible={showSnippets}
                onClose={() => setShowSnippets(false)}
                onSelect={handleSnippetSelect}
                activeSession={activeSession}
            />

            <KeyboardShortcutsMenu
                visible={showKeyboardShortcuts}
                onClose={() => setShowKeyboardShortcuts(false)}
                onSelect={onKeyboardShortcut}
            />
        </>
    );
};

export default TerminalActionsMenu;
