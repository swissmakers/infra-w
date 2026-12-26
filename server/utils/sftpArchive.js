const { once } = require("events");
const { Readable } = require("stream");
const { sftpCall } = require("./sftpHelpers");

const SMALL_FILE = 256 * 1024;
const READ_AHEAD = 16;
const SKIP_REPORT_NAME = "_INFRA-W_SKIPPED.txt";

const REASONS = { 2: "no longer exists", 3: "permission denied" };
const reasonOf = (err) => REASONS[err.code] || err.message || "read error";

// SFTP status codes concern one file; anything else (timeout, abort, lost channel) ends the whole transfer
const isItemError = (err) => typeof err?.code === "number";

const joinRemote = (dir, name) => (dir === "/" ? `/${name}` : `${dir}/${name}`);

const typeOf = ({ attrs, longname }) => {
    if (attrs?.mode === undefined) return { d: "directory", "-": "file", l: "symlink" }[longname?.[0]] || "special";
    if (attrs.isDirectory()) return "directory";
    if (attrs.isFile()) return "file";
    return attrs.isSymbolicLink() ? "symlink" : "special";
};

const entryData = (name, attrs) => ({
    name,
    ...(attrs?.mtime && { date: new Date(attrs.mtime * 1000) }),
    ...(attrs?.mode !== undefined && { mode: attrs.mode & 0o777 }),
});

/**
 * Adds remote files and folders to a zip archive, one entry at a time.
 * roots: [{ remotePath, name }], name being the path inside the archive.
 * Unreadable, vanished and special files are skipped and returned in `skipped`.
 */
const addToArchive = async (sftp, archive, roots, { signal, waitForDrain }) => {
    const result = { files: 0, bytes: 0, skipped: [] };
    const call = (run) => sftpCall(signal, run);
    const close = (handle) => sftp.close(handle, () => {});

    const skip = (path, reason) => result.skipped.push({ path, reason });
    const skipOrThrow = (err, path) => {
        if (!isItemError(err)) throw err;
        skip(path, reasonOf(err));
    };

    const append = async (source, data) => {
        const added = once(archive, "entry", { signal });
        archive.append(source, data);
        await added;
        await waitForDrain();
    };

    const readSmallFile = async (remotePath, size) => {
        let handle;
        try {
            handle = await call(done => sftp.open(remotePath, "r", done));
            const buffer = Buffer.allocUnsafe(size);
            let position = 0;
            while (position < size) {
                const read = await call(done => sftp.read(handle, buffer, position, size - position, position, done));
                if (!read) break;
                position += read;
            }
            return { buffer: buffer.subarray(0, position) };
        } catch (err) {
            if (!isItemError(err)) throw err;
            return { skipped: reasonOf(err) };
        } finally {
            if (handle) close(handle);
        }
    };

    const streamLargeFile = async (remotePath, data, size) => {
        let handle;
        try {
            handle = await call(done => sftp.open(remotePath, "r", done));
        } catch (err) {
            return skipOrThrow(err, remotePath);
        }

        let sent = 0, failure = null;
        // an error on a stream handed to archiver would stall the archive, so the stream always ends cleanly
        const source = Readable.from((async function* () {
            try {
                for (;;) {
                    const chunk = Buffer.allocUnsafe(SMALL_FILE);
                    const read = await call(done => sftp.read(handle, chunk, 0, SMALL_FILE, sent, done));
                    if (!read) return;
                    sent += read;
                    yield chunk.subarray(0, read);
                }
            } catch (err) {
                failure = err;
            }
        })());

        try {
            await append(source, data);
        } finally {
            source.destroy();
            close(handle);
        }

        if (failure) {
            if (!isItemError(failure)) throw failure;
            skip(remotePath, `incomplete, ${reasonOf(failure)} after ${sent} of ${size} bytes`);
        }
        result.files++;
        result.bytes += sent;
    };

    const addFiles = async (files) => {
        for (let i = 0; i < files.length; i += READ_AHEAD) {
            const batch = files.slice(i, i + READ_AHEAD);
            const small = await Promise.all(batch.map(file => (file.attrs.size <= SMALL_FILE ? readSmallFile(file.remotePath, file.attrs.size) : null)));

            for (const [index, file] of batch.entries()) {
                const data = entryData(file.name, file.attrs);
                if (!small[index]) await streamLargeFile(file.remotePath, data, file.attrs.size);
                else if (small[index].skipped) skip(file.remotePath, small[index].skipped);
                else {
                    await append(small[index].buffer, data);
                    result.files++;
                    result.bytes += small[index].buffer.length;
                }
            }
        }
    };

    const addDirectory = async (remotePath, name) => {
        let handle;
        try {
            handle = await call(done => sftp.opendir(remotePath, done));
        } catch (err) {
            return skipOrThrow(err, remotePath);
        }

        const directories = [];
        let empty = true;
        try {
            for (;;) {
                let list;
                try {
                    list = await call(done => sftp.readdir(handle, done));
                } catch (err) {
                    if (err.code !== 1) skipOrThrow(err, remotePath);
                    break;
                }

                const files = [];
                for (const item of list) {
                    const child = { remotePath: joinRemote(remotePath, item.filename), name: `${name}/${item.filename}`, attrs: item.attrs };
                    const type = typeOf(item);
                    if (type === "directory") directories.push(child);
                    else if (type === "file") files.push(child);
                    else skip(child.remotePath, type === "symlink" ? "symbolic link (not followed)" : "special file");
                }
                if (list.length) empty = false;
                await addFiles(files);
            }
        } finally {
            close(handle);
        }

        if (empty) await append("", { name: `${name}/` });
        for (const directory of directories) await addDirectory(directory.remotePath, directory.name);
    };

    for (const { remotePath, name } of roots) {
        let attrs;
        try {
            attrs = await call(done => sftp.stat(remotePath, done));
        } catch (err) {
            skipOrThrow(err, remotePath);
            continue;
        }
        if (attrs.isDirectory()) await addDirectory(remotePath, name);
        else await addFiles([{ remotePath, name, attrs }]);
    }

    return result;
};

const formatSkipReport = ({ skipped, files }) => [
    "INFRA-W: items that are not in this archive",
    `Created ${new Date().toISOString()}`,
    `Skipped ${skipped.length}, archived ${files} files`,
    "",
    ...skipped.map(({ path, reason }) => `${reason}\t${path}`),
    "",
].join("\n");

module.exports = { addToArchive, formatSkipReport, SKIP_REPORT_NAME };
