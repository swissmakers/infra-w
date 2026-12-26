const posixDirname = (p) => {
    if (!p || p === "/") return "/";
    const normalized = String(p).replace(/\/+$/, "");
    const i = normalized.lastIndexOf("/");
    if (i <= 0) return "/";
    return normalized.slice(0, i) || "/";
};

const isSftpDirStat = (st) => {
    if (!st) return false;
    if (typeof st.isDirectory === "function") return st.isDirectory();
    return (st.mode & 0o170000) === 0o040000;
};

const deleteFolderRecursive = (sftp, folderPath, callback) => {
    sftp.readdir(folderPath, (err, list) => {
        if (err) return err.code === 2 ? callback(null) : callback(err);

        if (!list || list.length === 0) {
            return sftp.rmdir(folderPath, (err) => callback(err?.code !== 2 ? err : null));
        }

        let remaining = list.length;
        let hasError = false;

        const onDeleted = (err) => {
            if (hasError) return;
            if (err && err.code !== 2) { hasError = true; return callback(err); }
            if (--remaining === 0) sftp.rmdir(folderPath, (err) => callback(err?.code !== 2 ? err : null));
        };

        list.forEach(file => {
            if (hasError) return;
            const fullPath = `${folderPath}/${file.filename}`;
            file.longname.startsWith("d") ? deleteFolderRecursive(sftp, fullPath, onDeleted) : sftp.unlink(fullPath, onDeleted);
        });
    });
};

const SEARCH_DEPTH = 3;
const SEARCH_READ_BUDGET = 200;
const SEARCH_TIMEOUT_MS = 5000;

const searchDirectories = (sftp, searchPath, callback, maxResults = 20) => {
    const isInside = searchPath.endsWith("/");
    const lastSlash = searchPath.lastIndexOf("/");
    const basePath = isInside ? searchPath.replace(/\/+$/, "") || "/" : lastSlash <= 0 ? "/" : searchPath.slice(0, lastSlash);
    const term = isInside ? "" : searchPath.slice(lastSlash + 1).toLowerCase();
    const query = searchPath.toLowerCase();
    const results = [];
    let reads = 0, finished = false;

    const finish = (err) => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        callback(err, err ? undefined : results.slice(0, maxResults));
    };
    const timer = setTimeout(() => finish(null), SEARCH_TIMEOUT_MS);
    const join = (dir, name) => (dir === "/" ? `/${name}` : `${dir}/${name}`);
    const readFolders = (dir) => new Promise((resolve) => {
        reads++;
        sftp.readdir(dir, (err, list) => resolve(err || !list ? [] : list
            .filter(item => item.longname.startsWith("d"))
            .map(item => join(dir, item.filename))));
    });

    (async () => {
        const children = await readFolders(basePath);
        results.push(...children.filter(path => path.slice(path.lastIndexOf("/") + 1).toLowerCase().startsWith(term)).sort());
        if (isInside) return finish(null);

        let level = children;
        for (let depth = 2; depth <= SEARCH_DEPTH && level.length && results.length < maxResults && !finished; depth++) {
            const next = [];
            for (const dir of level) {
                if (results.length >= maxResults || reads >= SEARCH_READ_BUDGET || finished) break;
                const folders = await readFolders(dir);
                results.push(...folders.filter(path => path.toLowerCase().includes(query)).sort());
                next.push(...folders);
            }
            level = next;
        }
        finish(null);
    })().catch(finish);
};

const OPERATIONS = {
    READY: 0x0, LIST_FILES: 0x1, CREATE_FILE: 0x4, CREATE_FOLDER: 0x5, DELETE_FILE: 0x6,
    DELETE_FOLDER: 0x7, RENAME_FILE: 0x8, ERROR: 0x9, SEARCH_DIRECTORIES: 0xA,
    RESOLVE_PATH: 0xB, MOVE_FILES: 0xC, COPY_FILES: 0xD, CHMOD: 0xE,
    STAT: 0xF, CHECKSUM: 0x10, FOLDER_SIZE: 0x11,
};

// one SFTP request that gives up on abort or when no answer comes: a dead channel never calls back
const sftpCall = (signal, run, timeout = 120000) => new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason);
    const settle = (finish, value) => {
        clearTimeout(timer);
        signal?.removeEventListener("abort", onAbort);
        finish(value);
    };
    const onAbort = () => settle(reject, signal.reason);
    const timer = setTimeout(() => settle(reject, new Error("The remote host did not answer in time")), timeout);
    signal?.addEventListener("abort", onAbort, { once: true });
    run((err, value) => (err ? settle(reject, err) : settle(resolve, value)));
});

const mkdirIfMissing = async (sftp, dir) => {
    try {
        await sftpCall(null, done => sftp.mkdir(dir, done));
    } catch (err) {
        // exists already, or a parallel upload created it in the meantime
        const stats = await sftpCall(null, done => sftp.stat(dir, done)).catch(() => null);
        if (!isSftpDirStat(stats)) throw err;
    }
};

const ensureSftpDir = async (sftp, dir) => {
    if (!dir || dir === "/") return;
    try {
        await mkdirIfMissing(sftp, dir);
    } catch (err) {
        if (err.code !== 2) throw err;
        await ensureSftpDir(sftp, posixDirname(dir));
        await mkdirIfMissing(sftp, dir);
    }
};

module.exports = {
    deleteFolderRecursive,
    searchDirectories,
    sftpCall,
    ensureSftpDir,
    posixDirname,
    OPERATIONS,
};
