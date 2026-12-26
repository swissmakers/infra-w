// An in-process SSH server with an in-memory file tree, for transfer tests
const { Server, utils } = require('ssh2');
const { createHostKey } = require('./host-key.cjs');

const STATUS = utils.sftp.STATUS_CODE;
const { OPEN_MODE } = utils.sftp;
const MODES = { file: 0o100644, dir: 0o040755, symlink: 0o120777, socket: 0o140755 };
const LONGNAME_TYPES = { file: '-', dir: 'd', symlink: 'l', socket: 's' };
const READDIR_BATCH = 100;

const parentOf = path => path.slice(0, path.lastIndexOf('/')) || '/';
const nameOf = path => path.slice(path.lastIndexOf('/') + 1);

const createSftpServer = ({ username = 'operator', password = 's3cret' } = {}) => {
    const nodes = new Map([['/', { type: 'dir', mode: MODES.dir }]]);
    const children = new Map([['/', []]]);
    const failures = new Map();
    const clients = new Set();
    const stats = { authentications: 0, channels: 0, openHandles: 0 };

    const add = (path, type, data = Buffer.alloc(0)) => {
        const parent = parentOf(path);
        if (!nodes.has(parent)) add(parent, 'dir');
        if (!nodes.has(path)) children.get(parent).push(nameOf(path));
        nodes.set(path, { type, mode: MODES[type], data: Buffer.from(data) });
        if (type === 'dir' && !children.has(path)) children.set(path, []);
    };
    const remove = path => {
        nodes.delete(path);
        children.delete(path);
        const siblings = children.get(parentOf(path));
        siblings?.splice(siblings.indexOf(nameOf(path)), 1);
    };
    const attrsOf = node => ({ mode: node.mode, uid: 1000, gid: 1000, size: node.data?.length ?? 4096, atime: 0, mtime: 1700000000 });

    const server = new Server({ hostKeys: [createHostKey()] }, client => {
        clients.add(client);
        client.setNoDelay(true);
        client.on('close', () => clients.delete(client)).on('error', () => {});
        client.on('authentication', ctx => {
            if (ctx.method !== 'password' || ctx.username !== username || ctx.password !== password) return ctx.reject(['password']);
            stats.authentications++;
            ctx.accept();
        }).on('ready', () => client.on('session', accept => accept().on('sftp', acceptSftp => {
            const sftp = acceptSftp();
            stats.channels++;
            const handles = new Map();
            let nextHandle = 0;
            const openHandle = (reqid, state) => {
                const handle = Buffer.alloc(4);
                handle.writeUInt32BE(nextHandle++);
                handles.set(handle.toString('hex'), state);
                stats.openHandles++;
                sftp.handle(reqid, handle);
            };
            const stateOf = handle => handles.get(handle.toString('hex'));
            const stat = (reqid, path) => (nodes.has(path) ? sftp.attrs(reqid, attrsOf(nodes.get(path))) : sftp.status(reqid, STATUS.NO_SUCH_FILE));

            sftp.on('REALPATH', (reqid, path) => sftp.name(reqid, [{ filename: path === '.' ? '/' : path, longname: path, attrs: {} }]))
                .on('STAT', stat).on('LSTAT', stat)
                .on('FSTAT', (reqid, handle) => sftp.attrs(reqid, attrsOf(stateOf(handle).node)))
                .on('OPENDIR', (reqid, path) => {
                    if (failures.get(path)?.open) return sftp.status(reqid, failures.get(path).open);
                    if (nodes.get(path)?.type !== 'dir') return sftp.status(reqid, STATUS.NO_SUCH_FILE);
                    openHandle(reqid, { path, names: [...children.get(path)], offset: 0 });
                })
                .on('READDIR', (reqid, handle) => {
                    const state = stateOf(handle);
                    if (state.offset >= state.names.length) return sftp.status(reqid, STATUS.EOF);
                    const pathOf = name => `${state.path === '/' ? '' : state.path}/${name}`;
                    const names = state.names.slice(state.offset, state.offset + READDIR_BATCH).filter(name => nodes.has(pathOf(name)));
                    state.offset += READDIR_BATCH;
                    sftp.name(reqid, names.map(name => {
                        const node = nodes.get(pathOf(name));
                        return { filename: name, longname: `${LONGNAME_TYPES[node.type]}rw-r--r-- 1 operator operator ${name}`, attrs: attrsOf(node) };
                    }));
                })
                .on('OPEN', (reqid, path, flags) => {
                    if (failures.get(path)?.open) return sftp.status(reqid, failures.get(path).open);
                    const writing = Boolean(flags & OPEN_MODE.WRITE);
                    if (writing && !nodes.has(parentOf(path))) return sftp.status(reqid, STATUS.NO_SUCH_FILE);
                    if (writing && (flags & OPEN_MODE.TRUNC || !nodes.has(path))) {
                        const mode = nodes.get(path)?.mode;
                        add(path, 'file');
                        if (mode) nodes.get(path).mode = mode;
                    }
                    const node = nodes.get(path);
                    if (!node || node.type === 'dir') return sftp.status(reqid, STATUS.NO_SUCH_FILE);
                    if (node.type !== 'file') return sftp.status(reqid, STATUS.FAILURE);
                    openHandle(reqid, { path, node });
                })
                .on('READ', (reqid, handle, offset, length) => {
                    const { path, node } = stateOf(handle);
                    const failure = failures.get(path);
                    if (failure?.read && offset >= (failure.readAfter || 0)) return sftp.status(reqid, failure.read);
                    if (offset >= node.data.length) return sftp.status(reqid, STATUS.EOF);
                    sftp.data(reqid, node.data.subarray(offset, offset + length));
                })
                .on('WRITE', (reqid, handle, offset, data) => {
                    // a client that gives up closes the file while its last writes are still on their way
                    const node = stateOf(handle)?.node;
                    if (!node) return sftp.status(reqid, STATUS.FAILURE);
                    if (offset + data.length > node.data.length) node.data = Buffer.concat([node.data, Buffer.alloc(offset + data.length - node.data.length)]);
                    data.copy(node.data, offset);
                    sftp.status(reqid, STATUS.OK);
                })
                .on('CLOSE', (reqid, handle) => {
                    if (handles.delete(handle.toString('hex'))) stats.openHandles--;
                    sftp.status(reqid, STATUS.OK);
                })
                .on('MKDIR', (reqid, path) => {
                    if (nodes.has(path)) return sftp.status(reqid, STATUS.FAILURE);
                    if (!nodes.has(parentOf(path))) return sftp.status(reqid, STATUS.NO_SUCH_FILE);
                    add(path, 'dir');
                    sftp.status(reqid, STATUS.OK);
                })
                .on('REMOVE', (reqid, path) => {
                    if (!nodes.has(path)) return sftp.status(reqid, STATUS.NO_SUCH_FILE);
                    remove(path);
                    sftp.status(reqid, STATUS.OK);
                })
                .on('FSETSTAT', (reqid, handle, attrs) => {
                    if (attrs.mode !== undefined) stateOf(handle).node.mode = (stateOf(handle).node.mode & 0o170000) | (attrs.mode & 0o7777);
                    sftp.status(reqid, STATUS.OK);
                });
            sftp.on('close', () => { stats.openHandles -= handles.size; handles.clear(); });
        })));
    });

    return {
        STATUS,
        stats,
        addFile: (path, data) => add(path, 'file', data),
        addDir: path => add(path, 'dir'),
        addSymlink: path => add(path, 'symlink'),
        addSocket: path => add(path, 'socket'),
        remove,
        // { open: status } refuses opening the path, { read: status, readAfter: bytes } fails reads from that offset on
        failOn: (path, failure) => failures.set(path, failure),
        has: path => nodes.has(path),
        typeOf: path => nodes.get(path)?.type,
        read: path => nodes.get(path)?.data,
        modeOf: path => nodes.get(path)?.mode & 0o7777,
        setMode: (path, mode) => { nodes.get(path).mode = (nodes.get(path).mode & 0o170000) | mode; },
        dropClients: () => clients.forEach(client => client.end()),
        listen: () => new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server.address().port))),
        close: () => { clients.forEach(client => client.end()); server.close(); },
    };
};

module.exports = { createSftpServer };
