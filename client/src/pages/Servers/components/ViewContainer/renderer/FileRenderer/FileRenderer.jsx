import { useContext, useEffect, useState, useRef, useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useWebSocket } from "@/common/hooks/useWebSocket.js";
import ActionBar from "@/pages/Servers/components/ViewContainer/renderer/FileRenderer/components/ActionBar";
import FileList from "@/pages/Servers/components/ViewContainer/renderer/FileRenderer/components/FileList";
import "./styles.sass";
import Icon from "@mdi/react";
import { mdiCloudUpload } from "@mdi/js";
import { getWebSocketUrl } from "@/common/utils/ConnectionUtil.js";
import UploadStatusBar from "@/pages/Servers/components/ViewContainer/renderer/FileRenderer/components/UploadStatusBar";
import { useUploadQueue } from "@/pages/Servers/components/ViewContainer/renderer/FileRenderer/hooks/useUploadQueue.js";
import { postDownload, sftpUrl, triggerDownload } from "@/common/utils/RequestUtil.js";
import { serverText } from "@/common/utils/serverMessages.js";
import { UserContext, usePreferences, useToast } from "@/common/contexts";
import { OPERATIONS, MAX_EDIT_SIZE, isPreviewable } from "./components/FileList/utils/fileUtils";

const readAllDirectoryEntries = (reader) => new Promise((resolve, reject) => {
    const out = [];
    const readBatch = () => {
        try {
            reader.readEntries((entries) => {
                if (!entries || entries.length === 0) return resolve(out);
                out.push(...entries);
                readBatch();
            }, reject);
        } catch (e) {
            reject(e);
        }
    };
    readBatch();
});

// a folder without anything in it is returned as an item without a file, so it is created too
const walkFileSystemEntry = async (entry, parentPath) => {
    const relativePath = `${parentPath}${entry.name}`;
    if (entry.isFile) return [{ file: await new Promise((resolve, reject) => entry.file(resolve, reject)), relativePath }];
    if (!entry.isDirectory) return [];

    const children = await readAllDirectoryEntries(entry.createReader());
    if (!children.length) return [{ relativePath }];
    const items = [];
    for (const child of children) items.push(...await walkFileSystemEntry(child, `${relativePath}/`));
    return items;
};

const collectDroppedItems = async (dataTransfer) => {
    // the browser empties the drop once the handler yields, so entries and files are taken before the first await
    const entries = [...(dataTransfer.items || [])].filter(item => item.kind === "file").map(item => item.webkitGetAsEntry?.()).filter(Boolean);
    const files = [...(dataTransfer.files || [])];
    if (!entries.length) return files.map(file => ({ file, relativePath: file.name }));
    return (await Promise.all(entries.map(entry => walkFileSystemEntry(entry, "")))).flat();
};

const pickFiles = (folder) => new Promise((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.webkitdirectory = folder;
    input.onchange = () => resolve([...input.files].map(file => ({ file, relativePath: file.webkitRelativePath || file.name })));
    input.click();
});

export const FileRenderer = ({ session, disconnectFromServer, setOpenFileEditors, isActive, onOpenTerminal }) => {
    const { t } = useTranslation();
    const { sessionToken } = useContext(UserContext);
    const { defaultViewMode } = usePreferences();
    const { sendToast, showError } = useToast();

    const [dragging, setDragging] = useState(false);
    const [directory, setDirectory] = useState("/");
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [history, setHistory] = useState(["/"]);
    const [historyIndex, setHistoryIndex] = useState(0);
    const [viewMode, setViewMode] = useState(defaultViewMode);
    const [directorySuggestions, setDirectorySuggestions] = useState([]);
    const [connectionError, setConnectionError] = useState(null);
    const [isReady, setIsReady] = useState(false);

    const pathCallbacks = useRef([]);
    const dropZoneRef = useRef(null);
    const reconnectAttemptsRef = useRef(0);
    const fileListRef = useRef(null);
    const propertiesHandlerRef = useRef(null);
    const lastSuccessfulDirectoryRef = useRef("/");
    const pendingNavigationRef = useRef(null);
    const hasAppliedInitialPathRef = useRef(false);

    const wsUrl = getWebSocketUrl("/api/ws/sftp", { sessionToken, sessionId: session.id });

    useEffect(() => {
        hasAppliedInitialPathRef.current = false;
    }, [session.id]);

    const downloadFile = (path) => triggerDownload(sftpUrl(session.id, { path }));

    const downloadMultipleFiles = (paths) => {
        if (!paths?.length) return;
        if (paths.length === 1) return downloadFile(paths[0]);
        postDownload(sftpUrl(session.id, { action: "/multi" }), { paths: JSON.stringify(paths) },
            error => showError(error, t("servers.fileManager.toast.error")));
    };

    const uploads = useUploadQueue({
        sessionId: session.id,
        onSettled: ({ uploaded, total, failed, cancelled, stopped }) => {
            listFiles();
            const first = failed[0];
            if (cancelled) sendToast("Info", t("servers.fileManager.toast.uploadCancelled", { uploaded, total }));
            else if (stopped) sendToast("Error", t("servers.fileManager.toast.uploadStopped", { uploaded, total, message: first.message }));
            else if (first) sendToast("Error", t("servers.fileManager.toast.uploadPartly", { uploaded, failed: failed.length, name: first.name, message: first.message }));
            else sendToast("Success", t("servers.fileManager.toast.uploadDone", { count: uploaded }));
        },
    });

    const uploadPicked = async (folder) => uploads.enqueue(directory, await pickFiles(folder));

    const processMessage = async (event) => {
        try {
            const data = await event.data.text();
            const operation = data.charCodeAt(0);
            let payload;
            try { payload = JSON.parse(data.slice(1)); } catch {}

            switch (operation) {
                case OPERATIONS.READY:
                    setIsReady(true);
                    setConnectionError(null);
                    reconnectAttemptsRef.current = 0;
                    if (payload?.initialPath && !hasAppliedInitialPathRef.current) {
                        hasAppliedInitialPathRef.current = true;
                        setDirectory(payload.initialPath);
                        setHistory([payload.initialPath]);
                        setHistoryIndex(0);
                        lastSuccessfulDirectoryRef.current = payload.initialPath;
                    }
                    break;
                case OPERATIONS.LIST_FILES:
                    if (payload?.files) {
                        setItems(payload.files);
                        setError(null);
                        lastSuccessfulDirectoryRef.current = directory;
                        pendingNavigationRef.current = null;
                    } else {
                        setError(t("servers.fileManager.toast.error"));
                        setItems([]);
                    }
                    setLoading(false);
                    break;
                case OPERATIONS.CREATE_FILE:
                case OPERATIONS.CREATE_FOLDER:
                case OPERATIONS.DELETE_FILE:
                case OPERATIONS.DELETE_FOLDER:
                case OPERATIONS.RENAME_FILE:
                case OPERATIONS.MOVE_FILES:
                case OPERATIONS.COPY_FILES:
                case OPERATIONS.CHMOD:
                    listFiles();
                    break;
                case OPERATIONS.ERROR: {
                    const message = serverText(t, payload?.message) || t("servers.fileManager.toast.error");
                    sendToast("Error", message);
                    propertiesHandlerRef.current?.({ operation });
                    if (payload?.operation === OPERATIONS.RESOLVE_PATH) pathCallbacks.current.shift();
                    if (pendingNavigationRef.current?.to === directory) {
                        const pending = pendingNavigationRef.current;
                        setDirectory(pending.from);
                        setHistory(pending.history);
                        setHistoryIndex(pending.historyIndex);
                        pendingNavigationRef.current = null;
                    } else if (payload?.operation === OPERATIONS.LIST_FILES) {
                        setError(message);
                    }
                    setLoading(false);
                    break;
                }
                case OPERATIONS.SEARCH_DIRECTORIES:
                    if (payload?.directories) setDirectorySuggestions(payload.directories);
                    break;
                case OPERATIONS.RESOLVE_PATH:
                    if (payload) pathCallbacks.current.shift()?.(payload);
                    break;
                case OPERATIONS.STAT:
                case OPERATIONS.CHECKSUM:
                case OPERATIONS.FOLDER_SIZE:
                    propertiesHandlerRef.current?.({ operation, payload });
                    break;
            }
        } catch (err) { console.error("Error processing SFTP message:", err); }
    };

    const handleWsError = useCallback((event) => {
        console.error("SFTP WebSocket error:", event);
        setConnectionError(t("servers.fileManager.states.connectionError"));
        setIsReady(false);
        if (reconnectAttemptsRef.current >= 3) {
            sendToast("Error", t("servers.fileManager.toast.connectionLost"));
            disconnectFromServer(session.id);
        }
    }, [disconnectFromServer, session.id, sendToast, t]);

    const handleWsClose = useCallback(() => setIsReady(false), []);
    const handleWsOpen = useCallback(() => { reconnectAttemptsRef.current = 0; setConnectionError(null); }, []);

    const { sendMessage, readyState } = useWebSocket(wsUrl, {
        onError: handleWsError,
        onMessage: processMessage,
        onClose: handleWsClose,
        onOpen: handleWsOpen,
        shouldReconnect: (e) => e.code !== 1000 && e.code < 4000 && ++reconnectAttemptsRef.current <= 3,
        reconnectAttempts: 3,
        reconnectInterval: 2000,
    });

    const sendOperation = useCallback((operation, payload = {}) => {
        if (readyState !== 1) return false;
        try {
            const payloadBytes = new TextEncoder().encode(JSON.stringify(payload));
            const message = new Uint8Array(1 + payloadBytes.length);
            message[0] = operation;
            message.set(payloadBytes, 1);
            sendMessage(message);
            return true;
        } catch { return false; }
    }, [sendMessage, readyState]);

    const createFile = (fileName) => sendOperation(OPERATIONS.CREATE_FILE, { path: `${directory}/${fileName}` });
    const createFolder = (folderName) => sendOperation(OPERATIONS.CREATE_FOLDER, { path: `${directory}/${folderName}` });
    const listFiles = useCallback(() => { setLoading(true); setError(null); sendOperation(OPERATIONS.LIST_FILES, { path: directory }); }, [directory, sendOperation]);
    const moveFiles = useCallback((sources, destination) => sendOperation(OPERATIONS.MOVE_FILES, { sources, destination }), [sendOperation]);
    const copyFiles = useCallback((sources, destination) => sendOperation(OPERATIONS.COPY_FILES, { sources, destination }), [sendOperation]);

    const changeDirectory = (newDirectory) => {
        if (newDirectory === directory) return;
        const nextHistory = historyIndex === history.length - 1
            ? [...history, newDirectory]
            : [...history.slice(0, historyIndex + 1), newDirectory];
        const nextHistoryIndex = historyIndex + 1;
        pendingNavigationRef.current = {
            from: directory,
            to: newDirectory,
            history,
            historyIndex,
        };
        setHistory(nextHistory);
        setHistoryIndex(nextHistoryIndex);
        setDirectory(newDirectory);
    };

    const goBack = () => {
        if (historyIndex > 0) {
            pendingNavigationRef.current = {
                from: directory,
                to: history[historyIndex - 1],
                history,
                historyIndex,
            };
            setHistoryIndex(historyIndex - 1);
            setDirectory(history[historyIndex - 1]);
        }
    };
    const goForward = () => {
        if (historyIndex < history.length - 1) {
            pendingNavigationRef.current = {
                from: directory,
                to: history[historyIndex + 1],
                history,
                historyIndex,
            };
            setHistoryIndex(historyIndex + 1);
            setDirectory(history[historyIndex + 1]);
        }
    };

    const handleDrag = async (e) => {
        if (e.dataTransfer.types.includes("application/x-sftp-files")) return;
        e.preventDefault();
        e.stopPropagation();
        if (e.type === "dragover") setDragging(true);
        else if (e.type === "dragleave" && !dropZoneRef.current.contains(e.relatedTarget)) setDragging(false);
        else if (e.type === "drop") {
            setDragging(false);
            collectDroppedItems(e.dataTransfer).then(dropped => uploads.enqueue(directory, dropped), (err) => {
                console.error("Drop handling error:", err);
                sendToast("Error", t("servers.fileManager.toast.uploadFailed", { message: err.message || String(err) }));
            });
        }
    };

    const searchDirectories = (searchPath) => sendOperation(OPERATIONS.SEARCH_DIRECTORIES, { searchPath });
    const openPath = (path, { revealFile = false } = {}) => {
        pathCallbacks.current.push(({ path: realPath, isDirectory, size }) => {
            if (isDirectory) return changeDirectory(realPath);
            if (revealFile) changeDirectory(realPath.slice(0, realPath.lastIndexOf("/")) || "/");
            if (isPreviewable(realPath)) handleOpenPreview(realPath);
            else if (size < MAX_EDIT_SIZE) handleOpenFile(realPath);
            else downloadFile(realPath);
        });
        sendOperation(OPERATIONS.RESOLVE_PATH, { path });
    };

    const handleOpenFile = (filePath) => setOpenFileEditors(prev => [...prev, { id: `${session.id}-${filePath}-${Date.now()}`, file: filePath, session, type: 'editor' }]);
    const handleOpenPreview = (filePath) => setOpenFileEditors(prev => [...prev, { id: `${session.id}-${filePath}-${Date.now()}`, file: filePath, session, type: 'preview' }]);

    useEffect(() => { if (isReady) listFiles(); }, [directory, isReady, listFiles]);

    return (
        <div className="file-renderer" ref={dropZoneRef} onDragOver={handleDrag} onDragLeave={handleDrag} onDrop={handleDrag}>
            <div className={`drag-overlay ${dragging ? "active" : ""}`}>
                <div className="drag-item">
                    <Icon path={mdiCloudUpload} />
                    <h2>{t("servers.fileManager.states.dropToUpload")}</h2>
                </div>
            </div>
            <div className="file-manager">
                <ActionBar path={directory} updatePath={changeDirectory} openPath={path => openPath(path, { revealFile: true })} createFile={() => fileListRef.current?.startCreateFile()}
                    createFolder={() => fileListRef.current?.startCreateFolder()} uploadFiles={() => uploadPicked(false)} uploadFolder={() => uploadPicked(true)} goBack={goBack} goForward={goForward} historyIndex={historyIndex}
                    historyLength={history.length} viewMode={viewMode} setViewMode={setViewMode} 
                    searchDirectories={searchDirectories} directorySuggestions={directorySuggestions} 
                    setDirectorySuggestions={setDirectorySuggestions} moveFiles={moveFiles} copyFiles={copyFiles} 
                    sessionId={session.id} />
                <FileList ref={fileListRef} items={items} path={directory} updatePath={changeDirectory} sendOperation={sendOperation}
                    downloadFile={downloadFile} downloadMultipleFiles={downloadMultipleFiles} setCurrentFile={handleOpenFile} setPreviewFile={handleOpenPreview} 
                    loading={loading} viewMode={viewMode} error={error || connectionError} openPath={openPath} session={session}
                    createFile={createFile} createFolder={createFolder} moveFiles={moveFiles} copyFiles={copyFiles} isActive={isActive}
                    onOpenTerminal={onOpenTerminal} onPropertiesMessage={(handler) => { propertiesHandlerRef.current = handler; }} />
            </div>
            <UploadStatusBar progress={uploads.progress} onCancel={uploads.cancel} />
        </div>
    );
};
