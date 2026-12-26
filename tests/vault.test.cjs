const { stub } = require('./support/isolate.cjs');
const { test, before, mock } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');

process.env.ENCRYPTION_KEY = '9'.repeat(64);

const asked = [];
let browserListens = false;
stub('../server/lib/StateBroadcaster', {
    EVENT_TYPES: { VAULT_UNLOCK_REQUIRED: 'VAULT_UNLOCK_REQUIRED' },
    notifySession: (sessionId, type) => { if (browserListens) asked.push([sessionId, type]); return browserListens; },
    broadcast() {}, notify() {}, forceLogoutSession() {},
});

const db = require('../server/utils/database');
require('../server/models/Integration');
const [Account, Organization, OrganizationMember, Identity, Credential, Passkey, VaultKey, Entry, SystemSettings] =
    ['Account', 'Organization', 'OrganizationMember', 'Identity', 'Credential', 'Passkey', 'VaultKey', 'Entry', 'SystemSettings'].map(name => require(`../server/models/${name}`));
const vault = require('../server/utils/vault');
const identities = require('../server/controllers/identity');
const { deletePasskey } = require('../server/controllers/passkey');
const { createSession } = require('../server/controllers/serverSession');
const { createSignInSession, revokeSessions } = require('../server/utils/sessionAuth');
const { createApiToken } = require('../server/utils/apiTokens');
const { decrypt } = require('../server/utils/encryption');

const ALICE = 1, BOB = 2, ORG = 1;
const access = (accountId, signInSessionId, impersonated = false) => ({ accountId, signInSessionId, impersonated });
const alice = access(ALICE, 11), aliceElsewhere = access(ALICE, 12), bob = access(BOB, 21);
const newKey = () => crypto.randomBytes(32).toString('base64url');
const passphrase = { kek: newKey(), salt: crypto.randomBytes(16).toString('base64url'), iterations: 600000 };
const storedSecret = async (identityId, type = 'password') => {
    const row = await db.query('SELECT secretEncrypted, secretIV, secretAuthTag FROM credentials WHERE identityId = ? AND type = ?',
        { replacements: [identityId, type], type: db.QueryTypes.SELECT });
    return decrypt(row[0].secretEncrypted, row[0].secretIV, row[0].secretAuthTag);
};
const secretsOf = (identityId, who) => identities.getIdentityCredentials(identityId, who);
// the real timer, also while a test replaces setTimeout to fast-forward the unlock wait
const pause = (setTimeout => ms => new Promise(resolve => setTimeout(resolve, ms)))(setTimeout);
const browserAsked = async (times) => {
    for (let waited = 0; asked.length < times; waited += 10) {
        assert.ok(waited < 3000, 'the browser was not asked to unlock');
        await pause(10);
    }
};
let personal, shared, bobs;

before(async () => {
    await db.sync();
    await SystemSettings.create({ id: 1, sessionIdleHours: 12, sessionMaxDays: 30 });
    for (const [id, username] of [[ALICE, 'alice'], [BOB, 'bob']]) await Account.create({ id, username, firstName: username, lastName: 'T', password: 'x' });
    await Organization.create({ id: ORG, name: 'Ops' });
    await OrganizationMember.create({ organizationId: ORG, accountId: ALICE, role: 'owner', status: 'active', invitedBy: ALICE });
    personal = await identities.createIdentity(ALICE, { name: 'my root', username: 'root', type: 'ssh', sshKey: 'PRIVATE KEY', passphrase: 'key pass' });
    shared = await identities.createIdentity(ALICE, { name: 'ops root', username: 'root', type: 'password', password: 'shared pw', organizationId: ORG });
    bobs = await identities.createIdentity(BOB, { name: 'bob', username: 'bob', type: 'password', password: 'bobs pw' });
});

test('setting up the vault moves the personal credentials of that account under its key', async () => {
    assert.equal(await vault.enable(alice, passphrase), null);
    assert.equal((await vault.enable(alice, passphrase)).code, 409);

    assert.deepEqual((await Identity.findAll({ order: [['id', 'ASC']] })).map(i => i.source), ['vault', 'local', 'local']);
    assert.match(await storedSecret(personal.id, 'ssh-key'), /^vault1:[\w-]+$/, 'the server key alone no longer yields the secret');
    assert.equal(await storedSecret(shared.id), 'shared pw');
    assert.equal(await storedSecret(bobs.id), 'bobs pw');

    assert.deepEqual(await secretsOf(personal.id, alice), { 'ssh-key': 'PRIVATE KEY', passphrase: 'key pass' });
    assert.deepEqual(await secretsOf(shared.id), { password: 'shared pw' }, 'shared identities need no vault');
    const status = await vault.status(alice);
    assert.deepEqual({ enabled: status.enabled, unlocked: status.unlocked, passphrase: status.passphrase },
        { enabled: true, unlocked: true, passphrase: { salt: passphrase.salt, iterations: 600000 } });
    assert.deepEqual(await vault.status(bob), { enabled: false, unlocked: false, passphrase: null, passkeys: [] });
});

test('the vault opens only for the sign-in session that unlocked it', async () => {
    await assert.rejects(secretsOf(personal.id, aliceElsewhere), { code: 423, message: 'The vault is locked' });
    await assert.rejects(secretsOf(personal.id, access(ALICE, 11, true)), { code: 423, message: 'The vault of another user cannot be opened' });
    await assert.rejects(secretsOf(personal.id, access(ALICE, null)), { code: 423, message: 'The vault cannot be opened with an API token' });
    await assert.rejects(secretsOf(personal.id, access(BOB, 11)), { code: 423 }, 'a session id of another account does not help');
    await assert.rejects(secretsOf(personal.id), { code: 423 });

    assert.equal((await vault.unlock(aliceElsewhere, { kek: newKey() })).code, 401);
    assert.equal((await vault.unlock(bob, { kek: passphrase.kek })).code, 404, 'bob has no vault');
    assert.equal(await vault.unlock(aliceElsewhere, { kek: passphrase.kek }), null);
    assert.equal((await secretsOf(personal.id, aliceElsewhere))['ssh-key'], 'PRIVATE KEY');

    vault.lock(12);
    await assert.rejects(secretsOf(personal.id, aliceElsewhere), { code: 423 });
    assert.equal((await secretsOf(personal.id, alice)).passphrase, 'key pass', 'locking one session leaves the other open');
});

test('a locked vault asks the browser and waits for the unlock, a refusal or the time limit', async () => {
    vault.lock(11);
    browserListens = true;

    const waiting = secretsOf(personal.id, alice), second = secretsOf(personal.id, alice);
    await browserAsked(1);
    await pause(50);
    assert.deepEqual(asked, [[11, 'VAULT_UNLOCK_REQUIRED']], 'the browser is asked once');
    await vault.unlock(alice, { kek: passphrase.kek });
    assert.equal((await waiting)['ssh-key'], 'PRIVATE KEY');
    assert.equal((await second)['ssh-key'], 'PRIVATE KEY');

    vault.lock(11);
    const refused = secretsOf(personal.id, alice);
    await browserAsked(2);
    vault.cancelUnlock(alice);
    await assert.rejects(refused, { code: 423, message: 'The vault was not unlocked' });

    mock.timers.enable({ apis: ['setTimeout'] });
    const ignored = secretsOf(personal.id, alice);
    await browserAsked(3);
    mock.timers.tick(2 * 60 * 1000);
    mock.timers.reset();
    await assert.rejects(ignored, { code: 423 });

    browserListens = false;
    await vault.unlock(alice, { kek: passphrase.kek });
});

test('new and changed personal identities are sealed; moving one to an organization takes it out of the vault', async () => {
    const created = await identities.createIdentity(ALICE, { name: 'db admin', username: 'postgres', type: 'password', password: 'first' }, alice);
    assert.equal((await Identity.findByPk(created.id)).source, 'vault');
    assert.match(await storedSecret(created.id), /^vault1:/);
    assert.equal((await identities.createIdentity(ALICE, { name: 'locked out', type: 'password', password: 'x' }, aliceElsewhere)).code, 423);
    assert.equal(await Identity.count({ where: { name: 'locked out' } }), 0);

    assert.equal((await identities.updateIdentity(ALICE, created.id, { password: 'second' }, aliceElsewhere)).code, 423);
    assert.equal((await identities.updateIdentity(ALICE, created.id, { name: 'db admin 2' }, aliceElsewhere)).success, true, 'renaming needs no key');
    assert.equal((await identities.updateIdentity(ALICE, created.id, { password: 'second' }, alice)).success, true);
    assert.deepEqual(await secretsOf(created.id, alice), { password: 'second' });

    assert.equal((await identities.moveIdentityToOrganization(ALICE, created.id, ORG, aliceElsewhere)).code, 423);
    assert.equal((await identities.moveIdentityToOrganization(ALICE, created.id, ORG, alice)).success, true);
    assert.equal((await Identity.findByPk(created.id)).source, 'local');
    assert.equal(await storedSecret(created.id), 'second');
    assert.deepEqual(await secretsOf(created.id), { password: 'second' });
});

test('a sealed secret only opens for the identity and field it was sealed for', async () => {
    const other = await identities.createIdentity(ALICE, { name: 'other', username: 'x', type: 'ssh', sshKey: 'OTHER KEY' }, alice);
    const [mine, theirs] = await Promise.all([personal.id, other.id].map(id => Credential.findOne({ where: { identityId: id, type: 'ssh-key' }, raw: false })));
    const original = mine.secret;
    mine.secret = theirs.secret;
    await mine.save();
    await assert.rejects(secretsOf(personal.id, alice));
    mine.secret = original;
    await mine.save();
    assert.equal((await secretsOf(personal.id, alice))['ssh-key'], 'PRIVATE KEY');
});

test('a passkey can unlock the vault, and the recovery passphrase can be replaced', async () => {
    const passkey = await Passkey.create({ accountId: ALICE, credentialId: 'cred-alice', credentialPublicKey: 'pk', credentialDeviceType: 'multiDevice', name: 'MacBook' });
    const passkeyKey = newKey();
    assert.equal((await vault.setKey(aliceElsewhere, { kek: passkeyKey, credentialId: 'cred-alice' })).code, 423, 'only with the vault open');
    assert.equal((await vault.setKey(alice, { kek: passkeyKey, credentialId: 'cred-of-someone-else' })).code, 404);
    assert.equal(await vault.setKey(alice, { kek: passkeyKey, credentialId: 'cred-alice' }), null);
    assert.deepEqual((await vault.status(alice)).passkeys, [{ id: passkey.id, name: 'MacBook', credentialId: 'cred-alice', unlocks: true }]);

    assert.equal((await vault.unlock(aliceElsewhere, { kek: newKey(), credentialId: 'cred-alice' })).code, 401);
    assert.equal(await vault.unlock(aliceElsewhere, { kek: passkeyKey, credentialId: 'cred-alice' }), null);
    assert.equal((await secretsOf(personal.id, aliceElsewhere))['ssh-key'], 'PRIVATE KEY');
    vault.lock(12);

    const replaced = { kek: newKey(), salt: crypto.randomBytes(16).toString('base64url'), iterations: 700000 };
    assert.equal(await vault.setKey(alice, replaced), null);
    assert.equal((await vault.unlock(aliceElsewhere, { kek: passphrase.kek })).code, 401, 'the old passphrase is out');
    assert.equal(await vault.unlock(aliceElsewhere, { kek: replaced.kek }), null);
    assert.deepEqual((await vault.status(alice)).passphrase, { salt: replaced.salt, iterations: 700000 });
    Object.assign(passphrase, replaced);
    vault.lock(12);

    assert.deepEqual(await deletePasskey(ALICE, passkey.id), { deleted: true });
    assert.equal(await VaultKey.count({ where: { kind: 'passkey' } }), 0, 'a deleted passkey unlocks nothing');
    assert.equal((await vault.unlock(aliceElsewhere, { kek: passkeyKey, credentialId: 'cred-alice' })).code, 404);
});

test('signing out locks the vault of that session', async () => {
    const { id } = await createSignInSession(await Account.findByPk(ALICE), { ip: '10.0.0.1', userAgent: 'test', method: 'password' });
    const session = access(ALICE, id);
    await vault.unlock(session, { kek: passphrase.kek });
    assert.equal((await vault.status(session)).unlocked, true);
    await revokeSessions([{ id, accountId: ALICE }]);
    assert.equal((await vault.status(session)).unlocked, false);
});

test('a connection with a vault identity is refused while the vault is locked and nobody can be asked', async () => {
    await Entry.create({ id: 100, name: 'host', type: 'server', accountId: ALICE, position: 0, config: { protocol: 'ssh', ip: '127.0.0.1', port: 1 } });
    const refused = await createSession(ALICE, 100, { identityId: personal.id, access: aliceElsewhere });
    assert.deepEqual(refused, { code: 423, message: 'The vault is locked' });
    assert.equal((await createSession(ALICE, 100, { identityId: personal.id, access: access(ALICE, null) })).code, 423, 'nor with an API token');
});

test('the vault API needs the account owner in a browser session', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/vault', require('../server/routes/vault'));
    const server = app.listen(0);
    const call = async (method, path, token, body) => {
        const response = await fetch(`http://127.0.0.1:${server.address().port}/api/vault${path}`,
            { method, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }, body: body && JSON.stringify(body) });
        return { status: response.status, data: await response.json() };
    };
    const account = await Account.findByPk(ALICE);
    const own = (await createSignInSession(account, { ip: '10.0.0.1', userAgent: 'test', method: 'password' })).token;
    const impersonating = (await createSignInSession(account, { ip: '10.0.0.1', userAgent: 'test', method: 'impersonation', impersonatorId: BOB })).token;
    const apiToken = (await createApiToken(ALICE, { name: 'ci', scope: 'write', days: 1 })).token;

    try {
        assert.equal((await call('GET', '', impersonating)).status, 403);
        assert.equal((await call('GET', '', apiToken)).status, 403);
        assert.deepEqual((await call('GET', '', own)).data.unlocked, false);
        assert.equal((await call('POST', '/unlock', own, { kek: 'too-short' })).status, 400);
        assert.equal((await call('POST', '/unlock', own, { kek: newKey() })).status, 401);
        assert.equal((await call('POST', '/unlock', own, { kek: passphrase.kek })).status, 200);
        assert.equal((await call('GET', '', own)).data.unlocked, true);
        assert.equal((await call('POST', '/lock', own)).status, 200);
        assert.equal((await call('DELETE', '', own)).status, 423);
    } finally {
        server.close();
    }
});

test('turning the vault off puts the credentials back under the server key; a reset drops them', async () => {
    assert.equal((await vault.disable(aliceElsewhere)).code, 423);
    assert.equal(await vault.disable(alice), null);
    assert.equal(await VaultKey.count(), 0);
    assert.equal(await Identity.count({ where: { source: 'vault' } }), 0);
    assert.equal(await storedSecret(personal.id, 'ssh-key'), 'PRIVATE KEY');
    assert.deepEqual(await secretsOf(personal.id), { 'ssh-key': 'PRIVATE KEY', passphrase: 'key pass' });
    assert.equal((await vault.status(alice)).unlocked, false);

    await vault.enable(alice, passphrase);
    vault.lock(11);
    assert.equal(await vault.reset(alice), null);
    assert.equal(await VaultKey.count(), 0);
    assert.equal((await Identity.findByPk(personal.id)).source, 'local', 'the identity stays');
    assert.deepEqual(await secretsOf(personal.id), {}, 'its secrets are gone');
    assert.deepEqual(await secretsOf(shared.id), { password: 'shared pw' });
});
