const { stub } = require('./support/isolate.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const express = require('express');
const { startPassbolt } = require('./support/passbolt-server.cjs');

process.env.ENCRYPTION_KEY = 'b'.repeat(64);
stub('../server/lib/StateBroadcaster', { EVENT_TYPES: {}, notifySession: () => false, broadcast() {}, notify() {}, forceLogoutSession() {} });

const db = require('../server/utils/database');
require('../server/models/Integration');
const [Account, Organization, OrganizationMember, Credential, PassboltAccount, SystemSettings] =
    ['Account', 'Organization', 'OrganizationMember', 'Credential', 'PassboltAccount', 'SystemSettings'].map(name => require(`../server/models/${name}`));
const vault = require('../server/utils/vault');
const passbolt = require('../server/utils/passbolt');
const identities = require('../server/controllers/identity');
const { createSignInSession } = require('../server/utils/sessionAuth');
const { decrypt } = require('../server/utils/encryption');

const ALICE = 1, BOB = 2, ORG = 1;
const alice = { accountId: ALICE, signInSessionId: 11, impersonated: false }, bob = { accountId: BOB, signInSessionId: 21, impersonated: false };
const kek = () => ({ kek: crypto.randomBytes(32).toString('base64url'), salt: 's'.repeat(22), iterations: 600000 });
const aliceKek = kek();
const ROOT_ENTRY = crypto.randomUUID(), DB_ENTRY = crypto.randomUUID(), NOTE_ENTRY = crypto.randomUUID();
const secretsOf = (identityId, who) => identities.getIdentityCredentials(identityId, who);
let remote, aliceAtPassbolt, bobAtPassbolt, rootIdentity;

before(async () => {
    remote = await startPassbolt();
    await db.sync();
    await SystemSettings.create({ id: 1, sessionIdleHours: 12, sessionMaxDays: 30 });
    for (const [id, username] of [[ALICE, 'alice'], [BOB, 'bob']]) await Account.create({ id, username, firstName: username, lastName: 'T', password: 'x' });
    await Organization.create({ id: ORG, name: 'Ops' });
    for (const accountId of [ALICE, BOB]) await OrganizationMember.create({ organizationId: ORG, accountId, role: accountId === ALICE ? 'owner' : 'member', status: 'active', invitedBy: ALICE });
    aliceAtPassbolt = await remote.addUser('alice');
    bobAtPassbolt = await remote.addUser('bob', '');
    await remote.share(ROOT_ENTRY, aliceAtPassbolt.userId, 'root password from passbolt');
    await remote.share(ROOT_ENTRY, bobAtPassbolt.userId, 'root password from passbolt');
    await remote.share(DB_ENTRY, aliceAtPassbolt.userId, { password: 'db password', description: 'postgres', totp: { secret_key: 'X' } });
    await remote.share(NOTE_ENTRY, aliceAtPassbolt.userId, { description: 'a note without a password' });
    await vault.enable(alice, aliceKek);
    await vault.enable(bob, kek());
});
after(() => remote.close());

test('an administrator sets the Passbolt server and its key is remembered', async () => {
    assert.equal((await passbolt.setServer('http://127.0.0.1:1')).code, 502);
    const saved = await passbolt.setServer(`${remote.url}/`);
    assert.equal(saved.url, remote.url);
    assert.match(saved.fingerprint, /^[0-9A-F]{40,64}$/);
    assert.deepEqual(await passbolt.status(ALICE), { url: remote.url, account: null });
});

test('linking signs in to Passbolt with the key and stores it in the vault', async () => {
    const elsewhere = { ...alice, signInSessionId: 12 };
    assert.equal((await passbolt.link(elsewhere, aliceAtPassbolt)).code, 423, 'only with the vault open');
    assert.equal((await passbolt.link(alice, { ...aliceAtPassbolt, passphrase: 'wrong' })).code, 400);
    assert.equal((await passbolt.link(alice, { ...aliceAtPassbolt, privateKey: 'not a key' })).code, 400);
    assert.equal((await passbolt.link(alice, { ...aliceAtPassbolt, userId: crypto.randomUUID() })).code, 404, 'Passbolt does not know this user');
    assert.equal(await PassboltAccount.count(), 0);

    assert.equal(await passbolt.link(alice, { ...aliceAtPassbolt, userId: `${remote.url}/app/users/view/${aliceAtPassbolt.userId}` }), null);
    const row = await PassboltAccount.findByPk(ALICE);
    assert.equal(row.userId, aliceAtPassbolt.userId);
    assert.match(decrypt(row.secretEncrypted, row.secretIV, row.secretAuthTag), /^vault1:[\w-]+$/, 'the key is not readable with the server key alone');
    assert.equal((await passbolt.status(ALICE)).account.keyFingerprint, row.keyFingerprint);
});

test('an identity can take its password from a Passbolt entry', async () => {
    assert.equal((await identities.createIdentity(ALICE, { name: 'root', username: 'root', type: 'password', source: 'passbolt', sourceRef: 'nonsense' })).code, 400);
    rootIdentity = await identities.createIdentity(ALICE, { name: 'root', username: 'root', type: 'password', source: 'passbolt',
        sourceRef: `${remote.url}/app/passwords/view/${ROOT_ENTRY.toUpperCase()}` });
    assert.deepEqual([rootIdentity.source, rootIdentity.sourceRef], ['passbolt', ROOT_ENTRY]);
    assert.equal(await Credential.count({ where: { identityId: rootIdentity.id } }), 0, 'nothing is stored in INFRA-W');

    assert.deepEqual(await secretsOf(rootIdentity.id, alice), { password: 'root password from passbolt' });
    const database = await identities.createIdentity(ALICE, { name: 'db', username: 'postgres', type: 'password', source: 'passbolt', sourceRef: DB_ENTRY });
    assert.deepEqual(await secretsOf(database.id, alice), { password: 'db password' }, 'entries with description and TOTP');
    assert.equal(remote.state.logins, 1, 'the sign-in from linking is reused');

    assert.equal((await identities.updateIdentity(ALICE, database.id, { sourceRef: 'x' })).code, 400);
    assert.equal((await identities.updateIdentity(ALICE, database.id, { sourceRef: NOTE_ENTRY })).success, true);
    await assert.rejects(secretsOf(database.id, alice), { code: 422, message: 'This Passbolt entry has no password' });
    await identities.updateIdentity(ALICE, database.id, { sourceRef: crypto.randomUUID() });
    await assert.rejects(secretsOf(database.id, alice), { code: 404 });
    assert.equal((await identities.listIdentities(ALICE)).find(i => i.id === rootIdentity.id).sourceRef, ROOT_ENTRY);
});

test('Passbolt identities need the vault of the asking user and their own Passbolt account', async () => {
    await assert.rejects(secretsOf(rootIdentity.id, { ...alice, signInSessionId: 12 }), { code: 423 });
    await assert.rejects(secretsOf(rootIdentity.id, { ...alice, signInSessionId: null }), { code: 423 });

    const shared = await identities.createIdentity(ALICE, { name: 'shared root', username: 'root', type: 'password', source: 'passbolt', sourceRef: ROOT_ENTRY, organizationId: ORG });
    await assert.rejects(secretsOf(shared.id, bob), { code: 409 }, 'bob has not linked Passbolt yet');
    assert.equal(await passbolt.link(bob, bobAtPassbolt), null, 'a key without passphrase works too');
    assert.deepEqual(await secretsOf(shared.id, bob), { password: 'root password from passbolt' }, 'read as bob, with what Passbolt shares with bob');
    await remote.share(DB_ENTRY, aliceAtPassbolt.userId, 'only alice');
    const aliceOnly = await identities.createIdentity(ALICE, { name: 'alice only', username: 'x', type: 'password', source: 'passbolt', sourceRef: DB_ENTRY, organizationId: ORG });
    await assert.rejects(secretsOf(aliceOnly.id, bob), { code: 404 }, 'Passbolt decides who may read an entry');
});

test('the sign-in to Passbolt ends with the vault session and is renewed when it expires', async () => {
    const before = remote.state.logins;
    await secretsOf(rootIdentity.id, alice);
    assert.equal(remote.state.logins, before);

    vault.lock(11);
    await vault.unlock(alice, { kek: aliceKek.kek });
    await secretsOf(rootIdentity.id, alice);
    assert.equal(remote.state.logins, before + 1, 'a new unlock signs in again');

    remote.state.tokenLifetime = 20;
    vault.lock(11);
    await vault.unlock(alice, { kek: aliceKek.kek });
    await secretsOf(rootIdentity.id, alice);
    await secretsOf(rootIdentity.id, alice);
    assert.equal(remote.state.logins, before + 3, 'a token about to expire is not used again');
    remote.state.tokenLifetime = 300;
});

test('a changed server key, a redirect and a second-factor demand are refused with the reason', async () => {
    vault.lock(11);
    await vault.unlock(alice, { kek: aliceKek.kek });
    remote.state.redirect = true;
    await assert.rejects(secretsOf(rootIdentity.id, alice), /redirect/);
    remote.state.redirect = false;

    remote.state.mfa = true;
    await assert.rejects(secretsOf(rootIdentity.id, alice), /second factor/);
    remote.state.mfa = false;

    await remote.replaceServerKey();
    vault.lock(11);
    await vault.unlock(alice, { kek: aliceKek.kek });
    await assert.rejects(secretsOf(rootIdentity.id, alice), /key of the Passbolt server has changed/);
    assert.match((await passbolt.setServer(remote.url)).fingerprint, /^[0-9A-F]+$/, 'an administrator confirms the new key');
    assert.deepEqual(await secretsOf(rootIdentity.id, alice), { password: 'root password from passbolt' });
});

test('turning the vault off or resetting it unlinks Passbolt; removing the server leaves a clear message', async () => {
    const app = express();
    app.use(express.json());
    app.use('/api/vault', require('../server/routes/vault'));
    const server = app.listen(0);
    const { id, token } = await createSignInSession(await Account.findByPk(BOB), { ip: '10.0.0.1', userAgent: 'test', method: 'password' });
    const call = (method, path) => fetch(`http://127.0.0.1:${server.address().port}/api/vault${path}`, { method, headers: { Authorization: `Bearer ${token}` } });
    try {
        assert.equal((await (await call('GET', '')).json()).passbolt.account.userId, bobAtPassbolt.userId);
        assert.equal((await call('POST', '/reset')).status, 200);
        assert.equal(await PassboltAccount.findByPk(BOB), null);
        assert.equal((await vault.status({ accountId: BOB, signInSessionId: id, impersonated: false })).enabled, false);
    } finally {
        server.close();
    }

    await passbolt.setServer('');
    await assert.rejects(secretsOf(rootIdentity.id, alice), { code: 409, message: 'No Passbolt server is set up' });
    assert.equal((await identities.createIdentity(ALICE, { name: 'later', type: 'password', source: 'passbolt', sourceRef: ROOT_ENTRY })).code, 409);
});
