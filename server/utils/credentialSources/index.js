const Credential = require("../../models/Credential");
const vault = require("../vault");
const passbolt = require("../passbolt");

const stored = async (identity) => Object.fromEntries((await Credential.findAll({ where: { identityId: identity.id } })).map(row => [row.type, row.secret]));

/*
 * Where the secrets of an identity come from, by its `source`.
 * read(identity, access) returns { password, "ssh-key", passphrase }; seal(identity, type, secret, access) returns what is stored.
 * `access` says who asks: { accountId, signInSessionId, impersonated }.
 */
const sources = {
    local: {
        read: stored,
        seal: (identity, type, secret) => secret,
    },
    vault: {
        async read(identity, access) {
            const key = await vault.requireKey(access);
            return Object.fromEntries(Object.entries(await stored(identity)).map(([type, secret]) => [type, vault.openSecret(key, identity, type, secret)]));
        },
        seal: async (identity, type, secret, access) => vault.sealSecret(await vault.requireKey(access), identity, type, secret),
    },
    // nothing is stored for these: the password stays in Passbolt
    passbolt: {
        read: passbolt.read,
    },
};

const needsVault = (identity) => Boolean(identity) && identity.source !== "local";

module.exports = { sources, needsVault };
