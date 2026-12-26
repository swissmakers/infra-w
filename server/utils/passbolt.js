const crypto = require("crypto");
const axios = require("axios");
const openpgp = require("openpgp");
const SystemSettings = require("../models/SystemSettings");
const PassboltAccount = require("../models/PassboltAccount");
const { encrypt, decrypt } = require("./encryption");
const { createHttpsAgent } = require("./security");
const vault = require("./vault");

/*
 * Passbolt as a source of identity passwords. An INFRA-W account links its Passbolt account by storing the
 * Passbolt private key and its passphrase in the account's vault. With the vault open, the server signs in to
 * Passbolt as that user (JWT login, proven with the key) and reads the secret of the entry an identity points to.
 */

const TIMEOUT = 10000;
const CHALLENGE_LIFETIME = 120;
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

const fail = (code, message) => Object.assign(new Error(message), { code });
const answerOf = (error) => ({ code: error.code >= 400 && error.code < 600 ? error.code : 502, message: error.message });

// sign-ins to Passbolt, kept as long as the vault key they belong to
const sessions = new WeakMap();

const call = async (baseUrl, method, path, { body, headers } = {}) => {
    let response;
    try {
        response = await axios({ method, url: `${baseUrl}${path}`, data: body, timeout: TIMEOUT, httpsAgent: createHttpsAgent(),
            // a redirect would carry the login or the token to another address
            maxRedirects: 0, validateStatus: () => true, headers: { Accept: "application/json", ...headers } });
    } catch (error) {
        throw fail(502, `Passbolt is not reachable: ${error.message}`);
    }
    if (response.status >= 300 && response.status < 400) throw fail(502, "Passbolt answered with a redirect; check its address");
    if (response.status === 403 && response.data?.body?.mfa_providers) throw fail(502, "Passbolt asks for a second factor, which INFRA-W cannot answer");
    if (response.status >= 400) throw fail(response.status === 404 ? 404 : 502, `Passbolt refused the request: ${response.data?.header?.message || response.status}`);
    return response;
};

const fetchServerKey = async (baseUrl) => {
    const response = await call(baseUrl, "GET", "/auth/verify.json");
    const { keydata, fingerprint } = response.data?.body || {};
    if (!keydata || !fingerprint) throw fail(502, "This address did not answer like a Passbolt server");
    const csrf = [response.headers["set-cookie"] || []].flat().map(cookie => cookie.match(/^csrfToken=([^;]+)/)?.[1]).find(Boolean);
    return { keydata, fingerprint: fingerprint.toUpperCase(), csrf };
};

const unlockKey = async (armoredKey, passphrase) => {
    let key;
    try {
        key = await openpgp.readPrivateKey({ armoredKey });
    } catch {
        throw fail(400, "This is not an OpenPGP private key");
    }
    if (key.isDecrypted()) return key;
    try {
        return await openpgp.decryptKey({ privateKey: key, passphrase });
    } catch {
        throw fail(400, "The passphrase of the Passbolt key is not correct");
    }
};

// signs in with the user's key; the server proves itself by returning the token only it could decrypt
const signIn = async ({ url, serverKey, fingerprint }, { userId, privateKey: armoredKey, passphrase }) => {
    const privateKey = await unlockKey(armoredKey, passphrase);
    const live = await fetchServerKey(url);
    if (live.fingerprint !== fingerprint) throw fail(502, "The key of the Passbolt server has changed; an administrator has to confirm it in the settings");

    const pinned = await openpgp.readKey({ armoredKey: serverKey });
    const verifyToken = crypto.randomUUID();
    const challenge = await openpgp.encrypt({
        message: await openpgp.createMessage({ text: JSON.stringify({ version: "1.0.0", domain: url, verify_token: verifyToken,
            verify_token_expiry: Math.floor(Date.now() / 1000) + CHALLENGE_LIFETIME }) }),
        encryptionKeys: pinned,
        signingKeys: privateKey,
    });

    const response = await call(url, "POST", "/auth/jwt/login.json", { body: { user_id: userId, challenge },
        headers: live.csrf ? { Cookie: `csrfToken=${live.csrf}`, "X-CSRF-Token": live.csrf } : {} });
    let answer;
    try {
        const { data } = await openpgp.decrypt({ message: await openpgp.readMessage({ armoredMessage: response.data.body.challenge }), decryptionKeys: privateKey });
        answer = JSON.parse(data);
    } catch {
        throw fail(502, "Passbolt answered the sign-in with something this key cannot read");
    }
    if (answer.verify_token !== verifyToken || !answer.access_token) throw fail(502, "The Passbolt server did not prove its identity");

    const { exp } = JSON.parse(Buffer.from(answer.access_token.split(".")[1] || "", "base64url").toString() || "{}");
    return { url, privateKey, accessToken: answer.access_token, expiresAt: exp ? exp * 1000 : Date.now() + 60000 };
};

const readSecret = async (session, resourceId) => {
    const response = await call(session.url, "GET", `/secrets/resource/${resourceId}.json`, { headers: { Authorization: `Bearer ${session.accessToken}` } });
    const { data } = await openpgp.decrypt({ message: await openpgp.readMessage({ armoredMessage: response.data.body.data }), decryptionKeys: session.privateKey });
    return data;
};

// older entries hold the bare password, newer ones a JSON object with password, description and more
const passwordOf = (secret) => {
    let parsed = null;
    try {
        parsed = JSON.parse(secret);
    } catch {}
    if (!parsed || typeof parsed !== "object") return secret;
    if (typeof parsed.password !== "string") throw fail(422, "This Passbolt entry has no password");
    return parsed.password;
};

// the id of an entry, from the id itself or from its address in Passbolt
const resourceIdOf = (reference) => String(reference || "").match(UUID)?.[0].toLowerCase() || null;

const serverSettings = async () => {
    const row = await SystemSettings.findByPk(1);
    return { url: row?.passboltUrl || null, serverKey: row?.passboltServerKey || null, fingerprint: row?.passboltServerFingerprint || null };
};

// stores the address together with the key the server shows now; that key is trusted from here on
const setServer = async (address) => {
    const url = address ? address.replace(/\/+$/, "") : null;
    try {
        const key = url ? await fetchServerKey(url) : null;
        await SystemSettings.update({ passboltUrl: url, passboltServerKey: key?.keydata || null, passboltServerFingerprint: key?.fingerprint || null }, { where: { id: 1 } });
        return { url, fingerprint: key?.fingerprint || null };
    } catch (error) {
        return answerOf(error);
    }
};

const accountLabel = (accountId) => `passbolt:${accountId}`;

const status = async (accountId) => {
    const [{ url }, account] = await Promise.all([serverSettings(), PassboltAccount.findByPk(accountId)]);
    return { url, account: account ? { userId: account.userId, keyFingerprint: account.keyFingerprint } : null };
};

// links the Passbolt account after a sign-in with it worked; needs the vault open
const link = async (access, { userId, privateKey, passphrase = "" }) => {
    const vaultKey = vault.keyOf(access);
    if (!vaultKey) return { code: 423, message: "The vault is locked" };
    const settings = await serverSettings();
    if (!settings.url) return { code: 409, message: "No Passbolt server is set up" };
    const user = resourceIdOf(userId);
    if (!user) return { code: 400, message: "The Passbolt user ID is not valid" };

    try {
        const session = await signIn(settings, { userId: user, privateKey, passphrase });
        const { encrypted, iv, authTag } = encrypt(vault.sealValue(vaultKey, accountLabel(access.accountId), JSON.stringify({ privateKey, passphrase })));
        await PassboltAccount.upsert({ accountId: access.accountId, userId: user, keyFingerprint: session.privateKey.getFingerprint().toUpperCase(),
            secretEncrypted: encrypted, secretIV: iv, secretAuthTag: authTag });
        sessions.set(vaultKey, session);
        return null;
    } catch (error) {
        return answerOf(error);
    }
};

const unlink = (accountId) => PassboltAccount.destroy({ where: { accountId } });

const sessionFor = async (access, vaultKey) => {
    const settings = await serverSettings();
    if (!settings.url) throw fail(409, "No Passbolt server is set up");
    const current = sessions.get(vaultKey);
    if (current && current.url === settings.url && current.expiresAt - 30000 > Date.now()) return current;

    const account = await PassboltAccount.findByPk(access.accountId);
    if (!account) throw fail(409, "Link your Passbolt account under Settings → Credential vault to use this identity");
    const stored = JSON.parse(vault.openValue(vaultKey, accountLabel(access.accountId), decrypt(account.secretEncrypted, account.secretIV, account.secretAuthTag)));
    const session = await signIn(settings, { userId: account.userId, ...stored });
    sessions.set(vaultKey, session);
    return session;
};

// the credential source: the password of the Passbolt entry the identity points to, read as the asking user
const read = async (identity, access) => {
    const vaultKey = await vault.requireKey(access);
    return { password: passwordOf(await readSecret(await sessionFor(access, vaultKey), identity.sourceRef)) };
};

module.exports = { read, resourceIdOf, passwordOf, serverSettings, setServer, status, link, unlink };
