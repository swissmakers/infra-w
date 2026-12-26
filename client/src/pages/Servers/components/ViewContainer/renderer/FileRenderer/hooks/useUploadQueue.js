import { useEffect, useMemo, useState } from "react";
import { sftpUrl, uploadFile } from "@/common/utils/RequestUtil.js";

const PARALLEL = 3;
const RETRY_DELAYS = [1000, 3000];
const RETRY_STATUS = [408, 429, 502, 503, 504];
// this many failures in a row mean the target is the problem (session gone, disk full, no permission), not the files
const STOP_AFTER_FAILURES = 5;
const PROGRESS_INTERVAL = 200;

const isTransient = (error) => error.transient || RETRY_STATUS.includes(error.status);

const newRun = () => ({ pending: [], running: 0, total: 0, done: 0, uploaded: 0, failed: [], failuresInARow: 0,
    bytesTotal: 0, bytesDone: 0, inFlight: new Map(), controller: new AbortController(), cancelled: false, stopped: false });

const createUploadQueue = ({ sessionId, onProgress }) => {
    let run = null, progressTimer = null, onSettled = () => {};

    const publish = () => {
        progressTimer ??= setTimeout(() => {
            progressTimer = null;
            if (!run) return;
            const bytesSent = run.bytesDone + [...run.inFlight.values()].reduce((sum, loaded) => sum + loaded, 0);
            onProgress({ filesDone: run.done, filesTotal: run.total, bytesSent, bytesTotal: run.bytesTotal });
        }, PROGRESS_INTERVAL);
    };

    const end = () => {
        clearTimeout(progressTimer);
        progressTimer = null;
        const ended = run;
        run = null;
        onProgress(null);
        return ended;
    };

    const upload = async (current, { targetDir, relativePath, file }) => {
        const path = `${targetDir.replace(/\/+$/, "")}/${relativePath}`;
        const { signal } = current.controller;

        for (let attempt = 0; ; attempt++) {
            try {
                await uploadFile(sftpUrl(sessionId, { action: "/upload", path, directory: !file }), file ?? null, {
                    signal,
                    onProgress: (loaded) => { current.inFlight.set(relativePath, loaded); publish(); },
                });
                current.uploaded++;
                current.failuresInARow = 0;
                return;
            } catch (error) {
                if (signal.aborted) return;
                if (attempt < RETRY_DELAYS.length && isTransient(error)) {
                    current.inFlight.delete(relativePath);
                    await new Promise(resolve => setTimeout(resolve, RETRY_DELAYS[attempt]));
                    continue;
                }
                current.failed.push({ name: relativePath, message: error.message });
                if (++current.failuresInARow >= STOP_AFTER_FAILURES && current.pending.length) {
                    current.stopped = true;
                    current.pending.length = 0;
                }
                return;
            }
        }
    };

    const pump = () => {
        const current = run;
        while (current.running < PARALLEL && current.pending.length) {
            const item = current.pending.shift();
            current.running++;
            upload(current, item).finally(() => {
                current.running--;
                current.done++;
                current.bytesDone += item.file?.size ?? 0;
                current.inFlight.delete(item.relativePath);
                if (run !== current) return;
                publish();
                pump();
            });
        }
        if (current.running || current.pending.length) return;
        const { uploaded, total, failed, cancelled, stopped } = end();
        onSettled({ uploaded, total, failed, cancelled, stopped });
    };

    return {
        // the component hands in its current handler on every render
        setOnSettled(handler) {
            onSettled = handler;
        },
        enqueue(targetDir, items) {
            if (!items.length) return;
            run ??= newRun();
            run.pending.push(...items.map(item => ({ ...item, targetDir })));
            run.total += items.length;
            run.bytesTotal += items.reduce((sum, item) => sum + (item.file?.size ?? 0), 0);
            publish();
            pump();
        },
        cancel() {
            if (!run) return;
            run.cancelled = true;
            run.pending.length = 0;
            run.controller.abort();
        },
        // the file manager is closing: stop without reporting to it
        dispose() {
            if (run) end().controller.abort();
        },
    };
};

/**
 * Uploads files and empty folders to a session's host, a few at a time.
 * enqueue(targetDir, items) takes [{ relativePath, file }]; an item without a file is an empty folder.
 * onSettled gets { uploaded, total, failed: [{ name, message }], cancelled, stopped } when everything queued is through.
 */
export const useUploadQueue = ({ sessionId, onSettled }) => {
    const [progress, setProgress] = useState(null);
    const queue = useMemo(() => createUploadQueue({ sessionId, onProgress: setProgress }), [sessionId]);
    useEffect(() => queue.setOnSettled(onSettled));
    useEffect(() => queue.dispose, [queue]);

    return { enqueue: queue.enqueue, cancel: queue.cancel, progress };
};
