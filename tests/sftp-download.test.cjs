const { startSftpHarness } = require('./support/sftp-harness.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { readZip } = require('./support/zip.cjs');
const AuditLog = require('../server/models/AuditLog');
const { AUDIT_ACTIONS } = require('../server/utils/auditActions');

const REPORT = '_INFRA-W_SKIPPED.txt';
let harness, remote;

before(async () => {
    harness = await startSftpHarness();
    remote = harness.remote;
    remote.addFile('/home/operator/notes.txt', 'hello from sftp\n');
});
after(() => harness.close());

const download = (path, token) => fetch(harness.url('', { path }, token));
const downloadZip = async (path) => {
    const response = await download(path);
    assert.equal(response.status, 200);
    return { response, zip: readZip(Buffer.from(await response.arrayBuffer())) };
};
const downloadSelection = async (paths) => {
    const response = await fetch(harness.url('/multi', {}), { method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ paths: JSON.stringify(paths) }) });
    return { response, zip: response.ok ? readZip(Buffer.from(await response.arrayBuffer())) : null };
};
const eventually = async (check, message) => {
    for (let waited = 0; !(await check()); waited += 25) {
        assert.ok(waited < 5000, message);
        await new Promise(resolve => setTimeout(resolve, 25));
    }
};
const noOpenHandles = () => eventually(() => remote.stats.openHandles === 0, 'a remote file is still open');
const report = (zip, name) => zip.read(name).toString().split('\n').filter(line => line.includes('\t')).map(line => line.split('\t'));

test('a file downloads over SFTP with the credentials typed in for the session, and is audited', async () => {
    const response = await download('/home/operator/notes.txt');
    assert.equal(response.status, 200);
    assert.equal(await response.text(), 'hello from sftp\n');
    await eventually(() => AuditLog.count({ where: { action: AUDIT_ACTIONS.FILE_DOWNLOAD, accountId: 1 } }), 'the download is not audited');
});

test('missing files answer 404; another account cannot use the session', async () => {
    assert.equal((await download('/home/operator/missing.txt')).status, 404);
    assert.equal((await download('/home/operator/notes.txt', harness.stranger)).status, 403);
});

test('a folder arrives as one zip named after it, with subfolders and empty folders', async () => {
    remote.addFile('/srv/site/index.html', '<h1>site</h1>');
    remote.addFile('/srv/site/assets/app.js', 'console.log(1)');
    remote.addFile('/srv/site/assets/empty.txt', '');
    remote.addDir('/srv/site/cache');

    const { response, zip } = await downloadZip('/srv/site');
    assert.match(response.headers.get('content-disposition'), /^attachment; filename="site\.zip"; filename\*=UTF-8''site\.zip$/);
    assert.deepEqual(zip.names.sort(), ['site/assets/app.js', 'site/assets/empty.txt', 'site/cache/', 'site/index.html']);
    assert.equal(zip.read('site/assets/app.js').toString(), 'console.log(1)');
    assert.equal(zip.read('site/assets/empty.txt').length, 0);
    await eventually(() => AuditLog.count({ where: { action: AUDIT_ACTIONS.FOLDER_DOWNLOAD } }), 'the folder download is not audited');
    const audit = await AuditLog.findOne({ where: { action: AUDIT_ACTIONS.FOLDER_DOWNLOAD } });
    assert.deepEqual(audit.details, { folderPath: '/srv/site', files: 3, skipped: 0 });
});

test('a folder with 12,000 files is zipped completely', async () => {
    for (let i = 0; i < 12000; i++) remote.addFile(`/srv/many/part-${Math.floor(i / 500)}/file-${i}.txt`, `content ${i}`);
    const started = Date.now();
    const { zip } = await downloadZip('/srv/many');
    assert.equal(zip.names.length, 12000);
    assert.equal(zip.read('many/part-23/file-11999.txt').toString(), 'content 11999');
    assert.ok(Date.now() - started < 30000, `took ${Date.now() - started} ms`);
});

test('items that cannot be read are skipped and listed inside the zip', async () => {
    remote.addFile('/srv/mixed/ok.txt', 'fine');
    remote.addFile('/srv/mixed/secret.key', 'no');
    remote.addFile('/srv/mixed/gone.txt', 'was here');
    remote.addFile('/srv/mixed/locked/inside.txt', 'x');
    remote.addSymlink('/srv/mixed/link');
    remote.addSocket('/srv/mixed/app.sock');
    remote.failOn('/srv/mixed/secret.key', { open: remote.STATUS.PERMISSION_DENIED });
    remote.failOn('/srv/mixed/gone.txt', { open: remote.STATUS.NO_SUCH_FILE });
    remote.failOn('/srv/mixed/locked', { open: remote.STATUS.PERMISSION_DENIED });

    const { zip } = await downloadZip('/srv/mixed');
    assert.deepEqual(zip.names.sort(), [`mixed/${REPORT}`, 'mixed/ok.txt']);
    assert.deepEqual(report(zip, `mixed/${REPORT}`).sort((a, b) => a[1].localeCompare(b[1])), [
        ['special file', '/srv/mixed/app.sock'],
        ['no longer exists', '/srv/mixed/gone.txt'],
        ['symbolic link (not followed)', '/srv/mixed/link'],
        ['permission denied', '/srv/mixed/locked'],
        ['permission denied', '/srv/mixed/secret.key'],
    ]);
    await noOpenHandles();
});

test('large files are streamed whole; a read error part way leaves a valid zip that names the file', async () => {
    const big = Buffer.alloc(3 * 1024 * 1024 + 17);
    for (let i = 0; i < big.length; i += 4096) big.writeUInt32LE(i, i);
    remote.addFile('/srv/big/image.bin', big);
    remote.addFile('/srv/big/broken.bin', big);
    remote.addFile('/srv/big/after.txt', 'still here');
    remote.failOn('/srv/big/broken.bin', { read: remote.STATUS.FAILURE, readAfter: 1024 * 1024 });

    const { zip } = await downloadZip('/srv/big');
    assert.ok(zip.read('big/image.bin').equals(big));
    assert.equal(zip.read('big/after.txt').toString(), 'still here');
    assert.equal(zip.read('big/broken.bin').length, 1024 * 1024);
    const [[reason, path]] = report(zip, `big/${REPORT}`);
    assert.equal(path, '/srv/big/broken.bin');
    assert.match(reason, /^incomplete, .* after 1048576 of 3145745 bytes$/);
    await noOpenHandles();
});

test('folder and file names keep their non-ASCII characters', async () => {
    remote.addFile('/srv/Größe üñí/straße.txt', 'ß');
    const { response, zip } = await downloadZip('/srv/Größe üñí');
    assert.equal(response.headers.get('content-disposition'),
        `attachment; filename="Gr__e ___.zip"; filename*=UTF-8''${encodeURIComponent('Größe üñí.zip')}`);
    assert.deepEqual(zip.names, ['Größe üñí/straße.txt']);
    const file = await download('/srv/Größe üñí/straße.txt');
    assert.match(file.headers.get('content-disposition'), /filename\*=UTF-8''stra%C3%9Fe\.txt$/);
});

test('two dots inside a name are fine, a parent folder segment is not', async () => {
    remote.addFile('/srv/dots/a..b.txt', 'dots');
    assert.equal(await (await download('/srv/dots/a..b.txt')).text(), 'dots');
    assert.equal((await download('/srv/dots/../dots/a..b.txt')).status, 400);
    assert.equal((await downloadSelection(['/srv/dots', '/srv/../etc'])).response.status, 400);
});

test('a selection becomes one zip; a missing item is listed instead of failing the download', async () => {
    const { response, zip } = await downloadSelection(['/srv/site', '/home/operator/notes.txt', '/srv/nowhere']);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('content-disposition'), /filename="infra-w-download-[\dT-]+\.zip"/);
    assert.ok(zip.has('notes.txt') && zip.has('site/index.html') && zip.has('site/cache/'));
    assert.deepEqual(report(zip, REPORT), [['no longer exists', '/srv/nowhere']]);
});

test('a download the client gives up on stops reading from the host', async () => {
    remote.addFile('/srv/abort/huge.bin', Buffer.alloc(64 * 1024 * 1024));
    const abort = new AbortController();
    const response = await fetch(harness.url('', { path: '/srv/abort' }), { signal: abort.signal });
    await response.body.getReader().read();
    abort.abort();
    await noOpenHandles();
});
