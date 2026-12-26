const { Router } = require("express");
const express = require("express");
const { resolveSession, accessFor } = require("../utils/sessionAuth");
const SessionManager = require("../lib/SessionManager");
const Entry = require("../models/Entry");
const { resolveIdentity } = require("../utils/identityResolver");
const { createAuditLog, AUDIT_ACTIONS, RESOURCE_TYPES } = require("../controllers/audit");
const { createSshClient, waitForReady } = require("../utils/sshClient");
const { ensureSftpDir, posixDirname, sftpCall } = require("../utils/sftpHelpers");
const { addToArchive, formatSkipReport, SKIP_REPORT_NAME } = require("../utils/sftpArchive");
const logger = require("../utils/logger");
const { ZipArchive } = require("archiver");
const sharp = require("sharp");
const { getClientIp } = require("../utils/requestIp");
const { once, setMaxListeners } = require("events");
const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { buffer: readBody } = require("stream/consumers");

const app = Router();
const THUMB_EXTS = new Set(["jpg", "jpeg", "png", "gif", "webp", "bmp"]);
const TIMEOUT = 30000;
const SMALL_UPLOAD = 1024 * 1024;
const UPLOAD_IDLE_TIMEOUT = 120000;
const MIME_TYPES = {
    pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png",
    gif: "image/gif", webp: "image/webp", svg: "image/svg+xml", mp4: "video/mp4",
    webm: "video/webm", mp3: "audio/mpeg", txt: "text/plain", json: "application/json",
    html: "text/html", css: "text/css", js: "application/javascript",
};

const getExt = (p) => p.split(".").pop()?.toLowerCase();
const baseName = (remotePath) => remotePath.split("/").filter(Boolean).pop() || "root";

const isValidRemotePath = (remotePath) => typeof remotePath === "string" && remotePath !== "" && !remotePath.split("/").includes("..");

const contentDisposition = (type, fileName) => {
    const fallback = fileName.replace(/[^\w .-]/g, "_").substring(0, 255);
    const encoded = encodeURIComponent(fileName).replace(/['()*]/g, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return `${type}; filename="${fallback}"; filename*=UTF-8''${encoded}`;
};

const sftpConnect = (ssh) => new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("SFTP timeout")), TIMEOUT);
    ssh.sftp((err, sftp) => { clearTimeout(t); err ? reject(err) : resolve(sftp); });
});

const validateSession = async (sessionToken, sessionId) => {
    const resolved = await resolveSession(sessionToken);
    if (!resolved) return { error: "Invalid session", status: 401 };

    const user = resolved.account;
    const serverSession = SessionManager.get(sessionId);
    if (!serverSession) return { error: "Session not found", status: 404 };
    if (serverSession.accountId !== user.id) return { error: "Unauthorized", status: 403 };

    const entry = await Entry.findByPk(serverSession.entryId);
    if (!entry) return { error: "Entry not found", status: 404 };

    const { identityId, directIdentity = null } = serverSession.configuration || {};
    const connection = SessionManager.getConnection(sessionId);
    const result = await resolveIdentity(entry, identityId, directIdentity, user.id);
    if (result.accessDenied) return { error: "You don't have access to this identity", status: 403 };
    const identity = result.identity !== undefined ? result.identity : result;

    if (!identity && !connection?.ssh) {
        return { error: "No identity configured", status: 400 };
    }

    return { user, serverSession, entry, identity, connection, access: accessFor(resolved.session, user.id) };
};

const openTransferChannel = (connection, sessionId) => {
    const forget = () => {
        if (connection.transferSftp === opening) connection.transferSftp = null;
    };
    const opening = sftpConnect(connection.ssh).then((sftp) => {
        sftp.on("close", forget).on("error", forget);
        SessionManager.registerSftpHandle(sessionId, sftp);
        return sftp;
    });
    opening.catch(forget);
    return opening;
};

// One SFTP channel per session carries all its HTTP transfers, on the connection the terminal or file manager already has.
// A session without a connection gets one for the request.
const acquireSftp = async (v) => {
    const { connection } = v;
    if (connection?.ssh) {
        connection.transferSftp ||= openTransferChannel(connection, v.serverSession.sessionId);
        return { sftp: await connection.transferSftp, release: () => {} };
    }

    const ssh = await createSshClient(v.entry, v.identity, v.user.id, { keepAlive: true, access: v.access });
    try {
        await waitForReady(ssh);
        return { sftp: await sftpConnect(ssh), release: () => ssh.end() };
    } catch (err) {
        ssh.end();
        throw err;
    }
};

// Runs one transfer with the session's SFTP channel; the session is not removed while it runs
const withSftp = async (req, res, run) => {
    const { sessionToken, sessionId } = req.query;
    if (!sessionToken || !sessionId) return res.status(400).json({ code: 400, message: "Missing parameters" });

    const v = await validateSession(sessionToken, sessionId);
    if (v.error) return res.status(v.status).json({ code: v.status, message: v.error });

    const endTransfer = SessionManager.trackTransfer(sessionId);
    let channel;
    try {
        channel = await acquireSftp(v);
        await run(channel.sftp, v);
    } finally {
        channel?.release();
        endTransfer();
    }
};

const handleError = (res, err) => {
    const code = err?.code;
    const message = String(err?.message || "");
    const status = (code === 2 || code === "ENOENT")
        ? 404
        : (code === 3 || code === "EACCES" || code === "EPERM" || /permission denied/i.test(message))
            ? 403
            : 500;
    const msg = status === 404 ? "Not found" : status === 403 ? "Permission denied" : (message || "Internal server error");
    // a locked vault is the user's to open, not a server error
    if (code === 423) return res.headersSent || res.destroyed || res.status(423).json({ code: 423, message });
    if (!res.headersSent && !res.destroyed) res.status(status).json({ code: status, message: msg });
};

// Streams the given remote files and folders as one zip; items that cannot be read are skipped and listed inside it
const sendZip = async (res, sftp, roots, zipName, reportName) => {
    const abort = new AbortController();
    // every SFTP request in flight listens for the abort
    setMaxListeners(64, abort.signal);
    const archive = new ZipArchive({ zlib: { level: 1 } });
    res.header("Content-Type", "application/zip");
    res.header("Content-Disposition", contentDisposition("attachment", zipName));

    const delivered = pipeline(archive, res);
    delivered.catch(err => abort.abort(err));
    const waitForDrain = () => (res.writableNeedDrain ? once(res, "drain", { signal: abort.signal }) : undefined);

    try {
        const result = await addToArchive(sftp, archive, roots, { signal: abort.signal, waitForDrain });
        if (result.skipped.length) archive.append(formatSkipReport(result), { name: reportName });
        archive.finalize().catch(() => {});
        await delivered;
        return result;
    } catch (err) {
        archive.destroy(err);
        await delivered.catch(() => {});
        throw err;
    }
};

const logSkipped = (remotePath, { skipped }) => {
    if (skipped.length) logger.warn("Download completed with skipped items", { path: remotePath, skipped: skipped.length, first: skipped.slice(0, 20) });
};

// after the headers are out the only honest answer is a broken download
const failDownload = (res, err, remotePath) => {
    if (!res.headersSent) return handleError(res, err);
    if (err?.code !== "ERR_STREAM_PREMATURE_CLOSE") logger.error("Download failed", { path: remotePath, error: err?.message });
    res.destroy();
};

const openForWrite = async (sftp, remotePath) => {
    const open = () => sftpCall(null, done => sftp.open(remotePath, "w", done));
    try {
        return await open();
    } catch (err) {
        if (err.code === 3) throw err;
        await ensureSftpDir(sftp, posixDirname(remotePath));
        return open();
    }
};

// Writes the source to the remote file and returns its size. A file that could not be written completely is removed:
// its previous content is gone once it is opened, and a partial file would pass for the real one.
const writeRemoteFile = async (sftp, remotePath, source) => {
    const handle = await openForWrite(sftp, remotePath);
    // the open handle keeps ssh2 from setting the mode to 0666; the window lets it send writes without waiting for each answer
    const target = sftp.createWriteStream(remotePath, { handle, highWaterMark: SMALL_UPLOAD });
    try {
        await pipeline(source, target);
        return target.bytesWritten;
    } catch (err) {
        await sftpCall(null, done => sftp.unlink(remotePath, done)).catch(() => {});
        throw err;
    }
};

const audit = (v, req, action, resource, details) => {
    createAuditLog({
        accountId: v.user.id, organizationId: v.entry.organizationId,
        action, resource, details, ipAddress: getClientIp(req), userAgent: req.headers["user-agent"],
    });
};

/**
 * POST /entries/sftp/upload
 * @summary Upload File via SFTP
 * @description Uploads a file to a remote server via SFTP. The file content should be sent as the raw request body. Requires an active session with SFTP capabilities.
 * @tags SFTP
 * @produces application/json
 * @param {string} sessionToken.query.required - Session authentication token
 * @param {string} sessionId.query.required - Active server session ID
 * @param {string} path.query.required - Remote destination path for the uploaded file
 * @param {string} directory.query - Set to "true" to create the path as a directory instead; the request has no body
 * @return {object} 200 - Upload successful with file path and size
 * @return {object} 400 - Missing parameters or invalid path
 * @return {object} 401 - Invalid session token
 * @return {object} 403 - Permission denied
 * @return {object} 404 - Session or entry not found
 * @return {object} 500 - Upload error
 */
app.post("/upload", async (req, res) => {
    const { path: remotePath, directory } = req.query;
    if (!remotePath) return res.status(400).json({ code: 400, message: "Missing parameters" });
    if (!isValidRemotePath(remotePath)) return res.status(400).json({ code: 400, message: "Invalid path" });

    // only while the body arrives: afterwards the remote host may take its time
    req.setTimeout(UPLOAD_IDLE_TIMEOUT, () => req.destroy(new Error("The upload stalled")));
    req.once("end", () => req.setTimeout(0));

    try {
        await withSftp(req, res, async (sftp, v) => {
            if (directory === "true") {
                await ensureSftpDir(sftp, remotePath);
                res.json({ success: true, path: remotePath });
                audit(v, req, AUDIT_ACTIONS.FOLDER_CREATE, RESOURCE_TYPES.FOLDER, { folderPath: remotePath });
                return;
            }

            // a small body is complete before the remote file is touched, so an interrupted upload cannot truncate it
            const small = Number(req.headers["content-length"]) <= SMALL_UPLOAD;
            const source = small ? Readable.from(await readBody(req)) : req;
            const size = await writeRemoteFile(sftp, remotePath, source);
            res.json({ success: true, path: remotePath, size });
            audit(v, req, AUDIT_ACTIONS.FILE_UPLOAD, RESOURCE_TYPES.FILE, { filePath: remotePath, fileSize: size });
        });
    } catch (err) {
        logger.error("Upload error", { error: err.message, path: remotePath });
        handleError(res, err);
    } finally {
        req.setTimeout(0);
    }
});

/**
 * GET /entries/sftp
 * @summary Download or Preview File via SFTP
 * @description Downloads a file or folder from a remote server via SFTP. Supports file preview, thumbnail generation for images, and folder download as ZIP archive named after the folder. Items of a folder that cannot be read are skipped and listed in a text file inside the archive.
 * @tags SFTP
 * @produces application/octet-stream
 * @produces application/zip
 * @produces image/jpeg
 * @param {string} sessionToken.query.required - Session authentication token
 * @param {string} sessionId.query.required - Active server session ID
 * @param {string} path.query.required - Remote file or folder path to download
 * @param {string} preview.query - Set to "true" to display file inline instead of downloading
 * @param {string} thumbnail.query - Set to "true" to generate a thumbnail (images only, max 10MB)
 * @param {number} size.query - Thumbnail size in pixels (50-300, default: 100)
 * @return {file} 200 - File content, ZIP archive, or thumbnail image
 * @return {object} 400 - Missing parameters or invalid path
 * @return {object} 401 - Invalid session token
 * @return {object} 403 - Permission denied
 * @return {object} 404 - File, session, or entry not found
 * @return {object} 500 - Download error
 */
app.get("/", async (req, res) => {
    const { path: remotePath, preview, thumbnail, size } = req.query;
    if (!remotePath) return res.status(400).json({ code: 400, message: "Missing parameters" });
    if (!isValidRemotePath(remotePath)) return res.status(400).json({ code: 400, message: "Invalid path" });

    const thumbSize = Math.min(Math.max(parseInt(size) || 100, 50), 300);

    try {
        await withSftp(req, res, async (sftp, v) => {
            const stats = await sftpCall(null, done => sftp.stat(remotePath, done));
            const fileName = baseName(remotePath);

            if (stats.isDirectory()) {
                const result = await sendZip(res, sftp, [{ remotePath, name: fileName }], `${fileName}.zip`, `${fileName}/${SKIP_REPORT_NAME}`);
                logSkipped(remotePath, result);
                audit(v, req, AUDIT_ACTIONS.FOLDER_DOWNLOAD, RESOURCE_TYPES.FOLDER,
                    { folderPath: remotePath, files: result.files, skipped: result.skipped.length });
                return;
            }

            // opened before any header is sent, so a missing or unreadable file still gets a proper answer
            const handle = await sftpCall(null, done => sftp.open(remotePath, "r", done));
            const source = sftp.createReadStream(remotePath, { handle });

            if (thumbnail === "true" && THUMB_EXTS.has(getExt(remotePath)) && stats.size <= 10 * 1024 * 1024) {
                res.header("Content-Type", "image/jpeg");
                res.header("Cache-Control", "public, max-age=3600");
                await pipeline(source, sharp().resize(thumbSize, thumbSize, { fit: "cover" }).jpeg({ quality: 80 }), res);
                return;
            }

            res.header("Content-Disposition", contentDisposition(preview === "true" ? "inline" : "attachment", fileName));
            res.header("Content-Length", stats.size);
            const ext = getExt(remotePath);
            if (MIME_TYPES[ext]) res.header("Content-Type", MIME_TYPES[ext]);
            await pipeline(source, res);

            audit(v, req, AUDIT_ACTIONS.FILE_DOWNLOAD, RESOURCE_TYPES.FILE, { filePath: remotePath, fileSize: stats.size });
        });
    } catch (err) {
        failDownload(res, err, remotePath);
    }
});

/**
 * POST /entries/sftp/multi
 * @summary Download Multiple Files via SFTP
 * @description Downloads multiple files and/or folders as a single ZIP archive. Supports mixed selection of files and folders. Items that cannot be read are skipped and listed in a text file inside the archive.
 * @tags SFTP
 * @consumes application/x-www-form-urlencoded
 * @produces application/zip
 * @param {string} sessionToken.query.required - Session authentication token
 * @param {string} sessionId.query.required - Active server session ID
 * @param {object} request.body.required - Request body containing paths array
 * @return {file} 200 - ZIP archive containing all requested files and folders
 * @return {object} 400 - Missing parameters, invalid paths format, or no paths provided
 * @return {object} 401 - Invalid session token
 * @return {object} 403 - Permission denied
 * @return {object} 404 - Session or entry not found
 * @return {object} 500 - Download error
 */
app.post("/multi", express.urlencoded({ extended: true, limit: "5mb" }), async (req, res) => {
    let paths = req.body?.paths;

    if (typeof paths === "string") {
        try { paths = JSON.parse(paths); }
        catch { return res.status(400).json({ code: 400, message: "Invalid paths format" }); }
    }

    if (!paths || !Array.isArray(paths) || paths.length === 0) return res.status(400).json({ code: 400, message: "No paths provided" });
    if (!paths.every(isValidRemotePath)) return res.status(400).json({ code: 400, message: "Invalid path" });

    try {
        await withSftp(req, res, async (sftp, v) => {
            const roots = paths.map(remotePath => ({ remotePath, name: baseName(remotePath) }));
            const timestamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
            const result = await sendZip(res, sftp, roots, `infra-w-download-${timestamp}.zip`, SKIP_REPORT_NAME);
            logSkipped(paths[0], result);
            audit(v, req, AUDIT_ACTIONS.FILE_DOWNLOAD, RESOURCE_TYPES.FILE, {
                paths,
                count: paths.length,
                files: result.files,
                skipped: result.skipped.length,
                connectionReason: v.serverSession.connectionReason || null,
            });
        });
    } catch (err) {
        failDownload(res, err, paths[0]);
    }
});

module.exports = app;
