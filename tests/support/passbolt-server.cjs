// A small Passbolt for tests: server key, JWT login with real OpenPGP messages, and secrets per user
const crypto = require('node:crypto');
const express = require('express');
const openpgp = require('openpgp');

const envelope = (body, status = 'success') => ({ header: { status, code: 200 }, body });
const b64 = value => Buffer.from(JSON.stringify(value)).toString('base64url');

const startPassbolt = async () => {
    const generate = (name, passphrase) => openpgp.generateKey({ userIDs: [{ name, email: `${name}@example.test` }], passphrase, format: 'armored' });
    let serverKeys = await generate('passbolt');
    const users = new Map();
    const secrets = new Map();
    const tokens = new Map();
    const state = { logins: 0, mfa: false, redirect: false, tokenLifetime: 300 };

    const app = express();
    app.use(express.json());
    app.use((req, res, next) => (state.redirect ? res.redirect(302, 'https://elsewhere.example.test/') : next()));

    app.get('/auth/verify.json', async (req, res) => {
        const key = await openpgp.readKey({ armoredKey: serverKeys.publicKey });
        res.cookie('csrfToken', 'csrf-fixture').json(envelope({ fingerprint: key.getFingerprint(), keydata: serverKeys.publicKey }));
    });

    app.post('/auth/jwt/login.json', async (req, res) => {
        const refuse = (code, message) => res.status(code).json({ header: { status: 'error', code, message }, body: null });
        if (req.get('X-CSRF-Token') !== 'csrf-fixture' || !/csrfToken=csrf-fixture/.test(req.get('Cookie') || '')) return refuse(403, 'Missing or incorrect CSRF cookie');
        const user = users.get(req.body.user_id);
        if (!user) return refuse(404, 'The user does not exist or is not active.');
        try {
            const privateKey = await openpgp.readPrivateKey({ armoredKey: serverKeys.privateKey });
            const publicKey = await openpgp.readKey({ armoredKey: user.publicKey });
            const { data } = await openpgp.decrypt({ message: await openpgp.readMessage({ armoredMessage: req.body.challenge }),
                decryptionKeys: privateKey, verificationKeys: publicKey, expectSigned: true });
            const challenge = JSON.parse(data);
            const now = Math.floor(Date.now() / 1000);
            if (challenge.version !== '1.0.0' || challenge.domain !== state.url) return refuse(400, 'The domain or version is not valid.');
            if (!(challenge.verify_token_expiry > now && challenge.verify_token_expiry < now + 600)) return refuse(400, 'The challenge expired.');

            state.logins++;
            const accessToken = `${b64({ alg: 'none' })}.${b64({ sub: req.body.user_id, exp: now + state.tokenLifetime })}.${crypto.randomBytes(8).toString('hex')}`;
            tokens.set(accessToken, req.body.user_id);
            const answer = await openpgp.encrypt({
                message: await openpgp.createMessage({ text: JSON.stringify({ version: '1.0.0', domain: state.url, verify_token: challenge.verify_token,
                    access_token: accessToken, refresh_token: crypto.randomUUID() }) }),
                encryptionKeys: publicKey, signingKeys: privateKey });
            res.json(envelope({ challenge: answer }));
        } catch {
            refuse(400, 'The credentials are invalid.');
        }
    });

    app.get('/secrets/resource/:id.json', (req, res) => {
        const userId = tokens.get((req.get('Authorization') || '').replace(/^Bearer /, ''));
        if (!userId) return res.status(401).json({ header: { status: 'error', code: 401, message: 'Authentication is required to continue.' }, body: null });
        if (state.mfa) return res.status(403).json({ header: { status: 'error', code: 403, message: 'MFA authentication is required.' }, body: { mfa_providers: ['totp'] } });
        const data = secrets.get(`${userId}:${req.params.id}`);
        if (!data) return res.status(404).json({ header: { status: 'error', code: 404, message: 'The secret does not exist.' }, body: null });
        res.json(envelope({ id: crypto.randomUUID(), user_id: userId, resource_id: req.params.id, data }));
    });

    const server = app.listen(0, '127.0.0.1');
    await new Promise(resolve => server.once('listening', resolve));
    state.url = `http://127.0.0.1:${server.address().port}`;

    return {
        state,
        url: state.url,
        // a Passbolt user with a key; returns what that user would enter in INFRA-W
        async addUser(name, passphrase = 'key passphrase') {
            const keys = await generate(name, passphrase);
            const userId = crypto.randomUUID();
            users.set(userId, keys);
            return { userId, privateKey: keys.privateKey, passphrase };
        },
        // shares an entry with a user: its secret is encrypted to that user's key, as Passbolt stores it
        async share(resourceId, userId, secret) {
            const message = await openpgp.createMessage({ text: typeof secret === 'string' ? secret : JSON.stringify(secret) });
            secrets.set(`${userId}:${resourceId}`, await openpgp.encrypt({ message, encryptionKeys: await openpgp.readKey({ armoredKey: users.get(userId).publicKey }) }));
        },
        expireTokens: () => tokens.clear(),
        async replaceServerKey() { serverKeys = await generate('passbolt'); },
        close: () => server.close(),
    };
};

module.exports = { startPassbolt };
