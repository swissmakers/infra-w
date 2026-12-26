const { startSftpHarness } = require('./support/sftp-harness.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const crypto = require('node:crypto');

let harness, remote;
before(async () => {
    harness = await startSftpHarness();
    remote = harness.remote;
    remote.addDir('/up');
});
after(() => harness.close());

const upload = (path, body, params = {}) => fetch(harness.url('/upload', { path, ...params }),
    { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body });
const eventually = async (check, message) => {
    for (let waited = 0; !(await check()); waited += 25) {
        assert.ok(waited < 5000, message);
        await new Promise(resolve => setTimeout(resolve, 25));
    }
};
// sends only the first part of the announced body and then drops the connection
const interruptedUpload = (path, announced, sent) => new Promise((resolve) => {
    const request = http.request(harness.url('/upload', { path }),
        { method: 'POST', headers: { 'Content-Type': 'application/octet-stream', 'Content-Length': announced } });
    request.on('error', () => {});
    request.write(Buffer.alloc(sent, 'x'), () => setTimeout(() => { request.destroy(); resolve(); }, 150));
});

test('a file is written with the folders above it', async () => {
    const response = await upload('/up/site/assets/css/app.css', 'body { margin: 0 }');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { success: true, path: '/up/site/assets/css/app.css', size: 18 });
    assert.equal(remote.read('/up/site/assets/css/app.css').toString(), 'body { margin: 0 }');
});

test('empty files and empty folders arrive too', async () => {
    assert.equal((await upload('/up/empty.txt', '')).status, 200);
    assert.equal(remote.read('/up/empty.txt').length, 0);
    assert.equal((await upload('/up/new/deep/folder', undefined, { directory: 'true' })).status, 200);
    assert.equal(remote.typeOf('/up/new/deep/folder'), 'dir');
    assert.equal((await upload('/up/new/deep/folder', undefined, { directory: 'true' })).status, 200, 'an existing folder is fine');
});

test('a large file is streamed to the host unchanged', async () => {
    const body = crypto.randomBytes(9 * 1024 * 1024 + 123);
    const response = await upload('/up/large.bin', body);
    assert.equal((await response.json()).size, body.length);
    assert.ok(remote.read('/up/large.bin').equals(body));
    await eventually(() => remote.stats.openHandles === 0, 'the remote file is still open');
});

test('uploading keeps the permissions of an existing file and does not open up a new one', async () => {
    remote.addFile('/up/private.key', 'old');
    remote.setMode('/up/private.key', 0o600);
    await upload('/up/private.key', 'new');
    assert.equal(remote.read('/up/private.key').toString(), 'new');
    assert.equal(remote.modeOf('/up/private.key'), 0o600);
    await upload('/up/fresh.txt', 'x');
    assert.equal(remote.modeOf('/up/fresh.txt'), 0o644);
});

test('an interrupted small upload leaves the existing file as it was', async () => {
    remote.addFile('/up/config.yml', 'key: value\n');
    await interruptedUpload('/up/config.yml', 200 * 1024, 50 * 1024);
    await new Promise(resolve => setTimeout(resolve, 200));
    assert.equal(remote.read('/up/config.yml').toString(), 'key: value\n');
});

test('an interrupted large upload does not leave a partial file behind', async () => {
    await interruptedUpload('/up/video.mp4', 8 * 1024 * 1024, 3 * 1024 * 1024);
    await eventually(() => !remote.has('/up/video.mp4'), 'the partial file is still there');
    await eventually(() => remote.stats.openHandles === 0, 'the remote file is still open');
});

test('uploads at the same time into a folder that does not exist yet all succeed', async () => {
    const responses = await Promise.all(Array.from({ length: 6 }, (_, i) => upload(`/up/batch/a/b/file-${i}.txt`, `file ${i}`)));
    assert.deepEqual(responses.map(response => response.status), [200, 200, 200, 200, 200, 200]);
    assert.equal(remote.read('/up/batch/a/b/file-5.txt').toString(), 'file 5');
});

test('path rules and remote refusals are reported', async () => {
    assert.equal((await upload('/up/notes..old.txt', 'x')).status, 200);
    assert.equal((await upload('/up/../etc/passwd', 'x')).status, 400);
    remote.failOn('/up/readonly.txt', { open: remote.STATUS.PERMISSION_DENIED });
    const refused = await upload('/up/readonly.txt', 'x');
    assert.equal(refused.status, 403);
    assert.equal((await refused.json()).message, 'Permission denied');
});
