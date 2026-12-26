const crypto = require("crypto");
const { Op } = require("sequelize");
const db = require("./database");
const VaultKey = require("../models/VaultKey");
const Identity = require("../models/Identity");
const Credential = require("../models/Credential");
const Passkey = require("../models/Passkey");
const { encrypt, decrypt } = require("./encryption");
const stateBroadcaster = require("../lib/StateBroadcaster");
const { EVENT_TYPES } = require("../lib/StateBroadcaster");

/*
 * A vault protects the personal credentials of one account with a key the server does not keep.
 * The vault key is stored only wrapped: once with a key derived from the recovery passphrase and once per passkey
 * that can unlock it (both derived in the browser). Unlocking hands the server the vault key for one sign-in
 * session; it stays in memory until that session ends, the user locks the vault, or the server restarts.
 */

const SEALED_PREFIX = "vault1:";
const UNLOCK_WAIT = 2 * 60 * 1000;
const KEY_BYTES = 32;

const unlocked = new Map();
const waiting = new Map();

const lockedError = (message) => Object.assign(new Error(message), { code: 423 });

const seal = (key, plaintext, aad) => {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv).setAAD(Buffer.from(aad));
    const sealed = Buffer.concat([cipher.update(plaintext), cipher.final()]);
    return Buffer.concat([iv, cipher.getAuthTag(), sealed]).toString("base64url");
};

const open = (key, sealed, aad) => {
    const data = Buffer.from(sealed, "base64url");
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, data.subarray(0, 12)).setAAD(Buffer.from(aad)).setAuthTag(data.subarray(12, 28));
    return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]);
};

const wrapAad = (accountId, kind, passkeyId) => `vault:${accountId}:${kind}:${passkeyId || 0}`;
const secretAad = (identity, type) => `identity:${identity.id}:${type}`;

const keyFrom = (encoded) => {
    const key = Buffer.from(String(encoded || ""), "base64url");
    return key.length === KEY_BYTES ? key : null;
};

const wrappedColumns = (kek, vaultKey, accountId, kind, passkeyId = null) => {
    const { encrypted, iv, authTag } = encrypt(seal(kek, vaultKey, wrapAad(accountId, kind, passkeyId)));
    return { wrappedEncrypted: encrypted, wrappedIV: iv, wrappedAuthTag: authTag };
};

const unwrap = (kek, row) => {
    try {
        return open(kek, decrypt(row.wrappedEncrypted, row.wrappedIV, row.wrappedAuthTag), wrapAad(row.accountId, row.kind, row.passkeyId));
    } catch {
        return null;
    }
};

const isEnabled = async (accountId) => (await VaultKey.count({ where: { accountId, kind: "passphrase" } })) > 0;

const keyOf = (access) => {
    const held = access && !access.impersonated && unlocked.get(access.signInSessionId);
    return held && held.accountId === access.accountId ? held.key : null;
};

const hold = (access, key) => {
    unlocked.set(access.signInSessionId, { accountId: access.accountId, key });
    waiting.get(access.signInSessionId)?.settle(key);
};

const lock = (signInSessionId) => {
    unlocked.get(signInSessionId)?.key.fill(0);
    unlocked.delete(signInSessionId);
};

const lockAccount = (accountId) => {
    for (const [signInSessionId, held] of unlocked) if (held.accountId === accountId) lock(signInSessionId);
};

// The vault key for this sign-in session. When the vault is locked the user's browser is asked to unlock it
// and the caller waits; API tokens and "Login as" sessions never get it.
const requireKey = (access) => {
    const key = keyOf(access);
    if (key) return key;
    if (!access?.signInSessionId) throw lockedError("The vault cannot be opened with an API token");
    if (access.impersonated) throw lockedError("The vault of another user cannot be opened");

    const pending = waiting.get(access.signInSessionId);
    if (pending) return pending.promise;
    if (!stateBroadcaster.notifySession(access.signInSessionId, EVENT_TYPES.VAULT_UNLOCK_REQUIRED, {})) {
        throw lockedError("The vault is locked");
    }

    let settle;
    const promise = new Promise((resolve, reject) => {
        const timer = setTimeout(() => settle(null), UNLOCK_WAIT);
        settle = (unlockedKey) => {
            clearTimeout(timer);
            waiting.delete(access.signInSessionId);
            if (unlockedKey) resolve(unlockedKey);
            else reject(lockedError("The vault was not unlocked"));
        };
    });
    waiting.set(access.signInSessionId, { promise, settle });
    return promise;
};

// for controllers that answer with { code, message }
const ensureUnlocked = async (access) => {
    try {
        await requireKey(access);
        return null;
    } catch (error) {
        if (error.code !== 423) throw error;
        return { code: 423, message: error.message };
    }
};

const cancelUnlock = (access) => waiting.get(access.signInSessionId)?.settle(null);

const sealSecret = (key, identity, type, secret) => SEALED_PREFIX + seal(key, Buffer.from(secret, "utf8"), secretAad(identity, type));
const openSecret = (key, identity, type, stored) => open(key, stored.slice(SEALED_PREFIX.length), secretAad(identity, type)).toString("utf8");

// for other secrets of the account that belong in its vault; `label` names what is sealed
const sealValue = (key, label, value) => SEALED_PREFIX + seal(key, Buffer.from(value, "utf8"), label);
const openValue = (key, label, stored) => open(key, stored.slice(SEALED_PREFIX.length), label).toString("utf8");

const personalIdentities = (accountId, source, transaction) =>
    Identity.findAll({ where: { accountId, organizationId: null, source }, transaction });

// rewrites the stored secrets of the given identities and marks them with their new source
const convert = async (identities, source, rewrite, transaction) => {
    for (const identity of identities) {
        for (const credential of await Credential.findAll({ where: { identityId: identity.id }, raw: false, transaction })) {
            credential.secret = rewrite(identity, credential.type, credential.secret);
            await credential.save({ transaction });
        }
    }
    await Identity.update({ source }, { where: { id: { [Op.in]: identities.map(identity => identity.id) } }, transaction });
};

const status = async (access) => {
    const rows = await VaultKey.findAll({ where: { accountId: access.accountId }, order: [["id", "ASC"]] });
    const passkeys = await Passkey.findAll({ where: { accountId: access.accountId }, attributes: ["id", "name", "credentialId"] });
    const passphrase = rows.find(row => row.kind === "passphrase");
    return {
        enabled: Boolean(passphrase),
        unlocked: Boolean(keyOf(access)),
        passphrase: passphrase ? { salt: passphrase.kdfSalt, iterations: passphrase.kdfIterations } : null,
        passkeys: passkeys.map(passkey => ({ id: passkey.id, name: passkey.name, credentialId: passkey.credentialId,
            unlocks: rows.some(row => row.passkeyId === passkey.id) })),
    };
};

const enable = async (access, { kek, salt, iterations }) => {
    const passphraseKey = keyFrom(kek);
    if (!passphraseKey) return { code: 400, message: "Invalid key" };
    if (await isEnabled(access.accountId)) return { code: 409, message: "The vault is already set up" };

    const vaultKey = crypto.randomBytes(KEY_BYTES);
    await db.transaction(async (transaction) => {
        await VaultKey.create({ accountId: access.accountId, kind: "passphrase", kdfSalt: salt, kdfIterations: iterations,
            ...wrappedColumns(passphraseKey, vaultKey, access.accountId, "passphrase") }, { transaction });
        await convert(await personalIdentities(access.accountId, "local", transaction), "vault",
            (identity, type, secret) => sealSecret(vaultKey, identity, type, secret), transaction);
    });
    hold(access, vaultKey);
    return null;
};

const unlock = async (access, { kek, credentialId }) => {
    const key = keyFrom(kek);
    const passkey = credentialId ? await Passkey.findOne({ where: { credentialId, accountId: access.accountId } }) : null;
    const row = credentialId
        ? passkey && await VaultKey.findOne({ where: { accountId: access.accountId, kind: "passkey", passkeyId: passkey.id } })
        : await VaultKey.findOne({ where: { accountId: access.accountId, kind: "passphrase" } });
    if (!row) return { code: 404, message: credentialId ? "This passkey does not unlock the vault" : "The vault is not set up" };

    const vaultKey = key && unwrap(key, row);
    if (!vaultKey) return { code: 401, message: credentialId ? "This passkey does not unlock the vault" : "The passphrase is not correct" };
    hold(access, vaultKey);
    return null;
};

// adds a passkey that unlocks the vault, or replaces the recovery passphrase; the vault has to be open
const setKey = async (access, { kek, salt, iterations, credentialId }) => {
    const vaultKey = keyOf(access);
    const key = keyFrom(kek);
    if (!vaultKey) return { code: 423, message: "The vault is locked" };
    if (!key) return { code: 400, message: "Invalid key" };

    if (!credentialId) {
        await VaultKey.update({ kdfSalt: salt, kdfIterations: iterations, ...wrappedColumns(key, vaultKey, access.accountId, "passphrase") },
            { where: { accountId: access.accountId, kind: "passphrase" } });
        return null;
    }

    const passkey = await Passkey.findOne({ where: { credentialId, accountId: access.accountId } });
    if (!passkey) return { code: 404, message: "Passkey not found" };
    await VaultKey.destroy({ where: { accountId: access.accountId, passkeyId: passkey.id } });
    await VaultKey.create({ accountId: access.accountId, kind: "passkey", passkeyId: passkey.id,
        ...wrappedColumns(key, vaultKey, access.accountId, "passkey", passkey.id) });
    return null;
};

const removePasskey = async (access, passkeyId) => {
    const removed = await VaultKey.destroy({ where: { accountId: access.accountId, kind: "passkey", passkeyId } });
    return removed ? null : { code: 404, message: "This passkey does not unlock the vault" };
};

const forget = async (accountId, transaction) => {
    await VaultKey.destroy({ where: { accountId }, transaction });
};

const disable = async (access) => {
    const vaultKey = keyOf(access);
    if (!vaultKey) return { code: 423, message: "The vault is locked" };

    await db.transaction(async (transaction) => {
        await convert(await personalIdentities(access.accountId, "vault", transaction), "local",
            (identity, type, secret) => openSecret(vaultKey, identity, type, secret), transaction);
        await forget(access.accountId, transaction);
    });
    lockAccount(access.accountId);
    return null;
};

// the passphrase is lost and no passkey opens the vault: the identities stay, their secrets are gone
const reset = async (access) => {
    await db.transaction(async (transaction) => {
        const identities = await personalIdentities(access.accountId, "vault", transaction);
        const ids = identities.map(identity => identity.id);
        await Credential.destroy({ where: { identityId: { [Op.in]: ids } }, transaction });
        await Identity.update({ source: "local" }, { where: { id: { [Op.in]: ids } }, transaction });
        await forget(access.accountId, transaction);
    });
    lockAccount(access.accountId);
    return null;
};

module.exports = { isEnabled, keyOf, requireKey, ensureUnlocked, cancelUnlock, lock, sealSecret, openSecret, sealValue, openValue,
    status, enable, unlock, setKey, removePasskey, disable, reset };
