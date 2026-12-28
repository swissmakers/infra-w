const { startSftpHarness } = require('./support/sftp-harness.cjs');
const { test, before, after, mock } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { startHeartbeat } = require('../server/utils/wsHeartbeat');

let harness, remote, SessionManager;
before(async () => {
    harness = await startSftpHarness();
    ({ remote, SessionManager } = harness);
    for (let i = 0; i < 5; i++) remote.addFile(`/data/file-${i}.txt`, `file ${i}`);
});
after(() => harness.close());

const download = path => fetch(harness.url('', { path })).then(response => response.text());
const upload = (path, body) => fetch(harness.url('/upload', { path }), { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body });
// the real timer, also while a test replaces setTimeout to fast-forward the release delay
const pause = (setTimeout => ms => new Promise(resolve => setTimeout(resolve, ms)))(setTimeout);
const eventually = async (check, message) => {
    for (let waited = 0; !(await check()); waited += 25) {
        assert.ok(waited < 5000, message);
        await pause(25);
    }
};
const closed = async socket => {
    socket.close();
    await once(socket, 'close');
    // lets the server see the close before the test goes on
    await pause(100);
};

test('without an open file manager every transfer signs in to the host on its own', async () => {
    assert.equal(await download('/data/file-0.txt'), 'file 0');
    assert.equal(await download('/data/file-1.txt'), 'file 1');
    assert.equal(remote.stats.authentications, 2);
});

test('with the file manager open all transfers use its connection and one channel between them', async () => {
    const fileManager = await harness.openFileManager();
    const before = { ...remote.stats };

    await Promise.all([0, 1, 2, 3, 4].map(i => download(`/data/file-${i}.txt`)));
    await Promise.all([0, 1, 2].map(i => upload(`/data/up-${i}.txt`, `up ${i}`)));
    assert.equal(remote.read('/data/up-2.txt').toString(), 'up 2');
    assert.equal(remote.stats.authentications, before.authentications, 'no further sign-in to the host');
    assert.equal(remote.stats.channels, before.channels + 1, 'one channel for all transfers');

    await closed(fileManager);
});

test('a file manager that reconnects finds its session and connection again', async () => {
    const first = await harness.openFileManager();
    const signIns = remote.stats.authentications;
    await closed(first);
    assert.ok(SessionManager.get(harness.sessionId), 'the session survives a dropped WebSocket');

    const second = await harness.openFileManager();
    assert.equal(remote.stats.authentications, signIns, 'the reconnect reuses the SSH connection');
    assert.equal(await download('/data/file-3.txt'), 'file 3');
    await closed(second);
});

test('an open window keeps its session, however long it is open', async () => {
    const { sessionId } = harness;
    const longAgo = () => { SessionManager.get(sessionId).lastActivity = new Date(Date.now() - 7 * 3600 * 1000); };
    const recent = () => Date.now() - SessionManager.get(sessionId).lastActivity < 60000;
    const fileManager = await harness.openFileManager();
    const heartbeat = startHeartbeat(harness.windows, 40);
    longAgo();
    await eventually(recent, 'the answered ping did not count as activity');
    assert.equal(SessionManager.cleanupOldSessions(), 0);

    await closed(fileManager);
    longAgo();
    await pause(120);
    clearInterval(heartbeat);
    assert.equal(recent(), false, 'without a window nothing keeps it');
    SessionManager.updateActivity(sessionId);
});

test('a session is kept while a transfer runs and removed once the file manager stays away', async () => {
    const fileManager = await harness.openFileManager();
    const endTransfer = SessionManager.trackTransfer(harness.sessionId);
    const session = SessionManager.get(harness.sessionId);

    session.lastActivity = new Date(Date.now() - 7 * 3600 * 1000);
    assert.equal(SessionManager.cleanupOldSessions(), 0, 'the sweep leaves a session with a transfer alone');

    mock.timers.enable({ apis: ['setTimeout'] });
    await closed(fileManager);
    mock.timers.tick(30000);
    assert.ok(SessionManager.get(harness.sessionId), 'still there, a transfer is running');
    endTransfer();
    mock.timers.tick(30000);
    mock.timers.reset();

    await eventually(() => !SessionManager.get(harness.sessionId), 'the session is still there');
});

test('a transfer with a vault identity needs the vault of the sign-in session that asks', async () => {
    const vault = require('../server/utils/vault');
    const identities = require('../server/controllers/identity');
    const { resolveSession } = require('../server/utils/sessionAuth');
    const access = { accountId: 1, signInSessionId: (await resolveSession(harness.owner)).session.id, impersonated: false };
    await vault.enable(access, { kek: 'k'.repeat(43), salt: 's'.repeat(22), iterations: 600000 });
    const identity = await identities.createIdentity(1, { name: 'operator', username: 'operator', type: 'password', password: 's3cret' }, access);
    const { sessionId } = SessionManager.create(1, 1, { renderer: 'sftp', identityId: identity.id });
    const viaVault = () => fetch(harness.url('', { path: '/data/file-0.txt', sessionId }));

    assert.equal(await (await viaVault()).text(), 'file 0');
    vault.lock(access.signInSessionId);
    const locked = await viaVault();
    assert.equal(locked.status, 423);
    assert.equal((await locked.json()).message, 'The vault is locked');
    SessionManager.remove(sessionId);
});
