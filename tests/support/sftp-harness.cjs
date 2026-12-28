// A signed-in owner with a file-manager session on an in-process SFTP host, behind the real transfer routes
const { stub } = require('./isolate.cjs');
const express = require('express');
const { WebSocket } = require('ws');
const { createSftpServer } = require('./sftp-server.cjs');

const startSftpHarness = async () => {
    process.env.ENCRYPTION_KEY = '5'.repeat(64);
    stub('../server/lib/StateBroadcaster', { notify() {}, notifySession: () => false, broadcast() {}, forceLogoutSession() {}, EVENT_TYPES: {} });

    const db = require('../../server/utils/database');
    const Account = require('../../server/models/Account');
    const Entry = require('../../server/models/Entry');
    const SystemSettings = require('../../server/models/SystemSettings');
    require('../../server/models/Integration');
    const SessionManager = require('../../server/lib/SessionManager');
    const { createSignInSession } = require('../../server/utils/sessionAuth');

    const remote = createSftpServer();
    const port = await remote.listen();
    const webSockets = require('express-ws')(express());
    const app = webSockets.app;
    app.use('/sftp', require('../../server/routes/sftp'));
    app.ws('/ws/sftp', require('../../server/routes/sftpWS'));
    await db.sync();
    await SystemSettings.create({ id: 1, sessionIdleHours: 12, sessionMaxDays: 30 });
    await Account.create({ id: 1, username: 'alice', firstName: 'A', lastName: 'L', password: 'x' });
    await Account.create({ id: 2, username: 'mallory', firstName: 'M', lastName: 'A', password: 'x' });
    await Entry.create({ id: 1, type: 'server', name: 'files-01', accountId: 1, config: { protocol: 'ssh', ip: '127.0.0.1', port } });
    const signIn = async (id, username) => (await createSignInSession({ id, username }, { ip: '127.0.0.1', userAgent: 'test', method: 'password' })).token;
    const owner = await signIn(1, 'alice'), stranger = await signIn(2, 'mallory');
    const { sessionId } = SessionManager.create(1, 1, { renderer: 'sftp', directIdentity: { username: 'operator', type: 'password', password: 's3cret' } });

    const http = app.listen(0, '127.0.0.1');
    await new Promise(resolve => http.once('listening', resolve));
    const base = `http://127.0.0.1:${http.address().port}/sftp`;
    const url = (action, params, token = owner) => `${base}${action}?${new URLSearchParams({ sessionToken: token, sessionId, ...params })}`;

    // resolves with the socket once the file manager is connected to the host, as the browser's file manager tab does
    const openFileManager = () => new Promise((resolve, reject) => {
        const socket = new WebSocket(`ws://127.0.0.1:${http.address().port}/ws/sftp?${new URLSearchParams({ sessionToken: owner, sessionId })}`);
        socket.once('message', () => resolve(socket)).once('close', code => reject(new Error(`File manager closed with ${code}`))).once('error', reject);
    });

    return { remote, owner, stranger, sessionId, url, openFileManager, SessionManager, windows: webSockets.getWss(),
        close: () => { http.close(); http.closeAllConnections(); remote.close(); SessionManager.remove(sessionId); } };
};

module.exports = { startSftpHarness };
