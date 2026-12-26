require('./support/isolate.cjs');
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');

process.env.ENCRYPTION_KEY = '7'.repeat(64);

const db = require('../server/utils/database');
const Account = require('../server/models/Account');
const { createSignInSession, resolveSession } = require('../server/utils/sessionAuth');
const Passkey = require('../server/models/Passkey');
const SystemSettings = require('../server/models/SystemSettings');
const { createPasskey } = require('./support/webauthn.cjs');

const ORIGIN = 'https://infra.example.test';
let server, base, token, impersonatedToken;

const call = async (path, { origin = ORIGIN, auth, body } = {}) => {
    const response = await fetch(`${base}${path}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(origin && { Origin: origin }), ...(auth && { Authorization: `Bearer ${auth}` }) },
        body: body && JSON.stringify(body),
    });
    return { status: response.status, data: await response.json() };
};

const register = async (passkey, { origin = ORIGIN, respondAs = origin } = {}) => {
    const options = await call('/api/accounts/passkeys/register/options', { origin, auth: token });
    assert.equal(options.status, 200);
    return call('/api/accounts/passkeys/register/verify',
        { origin, auth: token, body: { response: passkey.create(options.data, respondAs), name: 'Test device' } });
};

const signIn = async (passkey, { origin = ORIGIN } = {}) => {
    const options = await call('/api/auth/passkey/options', { origin });
    assert.equal(options.status, 200);
    return call('/api/auth/passkey/verify', { origin, body: { response: passkey.get(options.data, origin) } });
};

before(async () => {
    await db.sync();
    await SystemSettings.create({ id: 1, sessionIdleHours: 12, sessionMaxDays: 30 });
    await Account.create({ id: 1, username: 'alice', firstName: 'Alice', lastName: 'Admin', role: 'admin', password: 'x' });
    await Account.create({ id: 2, username: 'bob', firstName: 'Bob', lastName: 'User', password: 'x' });
    const bob = await Account.findByPk(2);
    token = (await createSignInSession(bob, { ip: '10.0.0.1', userAgent: 'test', method: 'password' })).token;
    impersonatedToken = (await createSignInSession(bob, { ip: '10.0.0.1', userAgent: 'test', method: 'impersonation', impersonatorId: 1 })).token;

    const app = express();
    app.use(express.json());
    app.use('/api/auth', require('../server/routes/auth'));
    app.use('/api/accounts/passkeys', require('../server/routes/passkey'));
    server = app.listen(0);
    base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

test('a passkey can be registered and then signs the account in', async () => {
    const passkey = createPasskey();
    const options = await call('/api/accounts/passkeys/register/options', { auth: token });
    assert.equal(options.data.rp.id, 'infra.example.test');
    assert.deepEqual(options.data.authenticatorSelection,
        { residentKey: 'required', userVerification: 'required', requireResidentKey: true });

    const registered = await call('/api/accounts/passkeys/register/verify',
        { auth: token, body: { response: passkey.create(options.data, ORIGIN), name: 'Test device' } });
    assert.equal(registered.status, 200, JSON.stringify(registered.data));
    assert.equal((await Passkey.findOne({ where: { credentialId: passkey.id } })).accountId, 2);

    const signedIn = await signIn(passkey);
    assert.equal(signedIn.status, 200, JSON.stringify(signedIn.data));
    assert.equal((await resolveSession(signedIn.data.token)).account.id, 2);
});

test('the origin comes from the request header, not from the body', async () => {
    const withoutOrigin = await call('/api/auth/passkey/options', { origin: null });
    assert.equal(withoutOrigin.status, 400);

    const response = await register(createPasskey(), { respondAs: 'https://evil.example.test' });
    assert.equal(response.status, 400);
});

test('an unknown passkey gets its own code', async () => {
    const response = await signIn(createPasskey());
    assert.equal(response.status, 401);
    assert.equal(response.data.code, 206);
});

test('a passkey without user verification is refused', async () => {
    assert.equal((await register(createPasskey({ userVerification: false }))).status, 400);
});

test('a challenge is used only once', async () => {
    const passkey = createPasskey();
    assert.equal((await register(passkey)).status, 200);
    const options = await call('/api/auth/passkey/options');
    const response = passkey.get(options.data, ORIGIN);
    assert.equal((await call('/api/auth/passkey/verify', { body: { response } })).status, 200);
    assert.equal((await call('/api/auth/passkey/verify', { body: { response } })).status, 400);
});

test('a locked account cannot sign in with its passkey', async () => {
    const passkey = createPasskey();
    assert.equal((await register(passkey)).status, 200);
    await Account.update({ disabled: true }, { where: { id: 2 } });
    const response = await signIn(passkey);
    await Account.update({ disabled: false }, { where: { id: 2 } });
    assert.equal(response.data.code, 205);
});

test('no passkey can be added while impersonating', async () => {
    const response = await call('/api/accounts/passkeys/register/options', { auth: impersonatedToken });
    assert.equal(response.status, 403);
});
