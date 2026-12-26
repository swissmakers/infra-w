const Identity = require("../models/Identity");
const Credential = require("../models/Credential");
const EntryIdentity = require("../models/EntryIdentity");
const { hasOrganizationAccess, getActiveOrgIds } = require("../utils/permission");
const { hasRole } = require("./organization");
const { sources } = require("../utils/credentialSources");
const vault = require("../utils/vault");
const passbolt = require("../utils/passbolt");
const { Op } = require("sequelize");
const logger = require("../utils/logger");
const stateBroadcaster = require("../lib/StateBroadcaster");

const MANAGERS_ONLY = { code: 403, message: "Only the owner and managers can change the identities of this organization" };

// every member may use a shared identity; changing it is for the owner and managers
const validateAccess = async (accountId, identity, { manage = false } = {}) => {
    if (!identity) return { valid: false, error: { code: 404, message: "Identity does not exist" } };
    if (identity.accountId && identity.accountId !== accountId) return { valid: false, error: { code: 403, message: "No permission to access this identity" } };
    if (identity.organizationId && !(await hasOrganizationAccess(accountId, identity.organizationId))) return { valid: false, error: { code: 403, message: "No access to this organization's identity" } };
    if (manage && identity.organizationId && !(await hasRole(accountId, identity.organizationId, "manager"))) return { valid: false, error: MANAGERS_ONLY };
    return { valid: true, identity };
};

const upsertCredential = async (identity, type, secret, access) => {
    const sealed = await sources[identity.source].seal(identity, type, secret, access);
    const existing = await Credential.findOne({ where: { identityId: identity.id, type }, raw: false });
    existing ? (existing.secret = sealed, await existing.save()) : await Credential.create({ identityId: identity.id, type, secret: sealed });
};

const syncCredentials = async (identity, type, { password, sshKey, passphrase }, access) => {
    const identityId = identity.id;
    const upsert = (credentialType, secret) => upsertCredential(identity, credentialType, secret, access);
    if (type === "password" && password) {
        await upsert("password", password);
        await Credential.destroy({ where: { identityId, type: { [Op.in]: ["ssh-key", "passphrase"] } } });
    } else if (type === "password-only" && password) {
        await upsert("password", password);
        await Credential.destroy({ where: { identityId, type: { [Op.in]: ["ssh-key", "passphrase"] } } });
    } else if (type === "both") {
        if (password) await upsert("password", password);
        if (sshKey) {
            await upsert("ssh-key", sshKey);
            passphrase ? await upsert("passphrase", passphrase) : await Credential.destroy({ where: { identityId, type: "passphrase" } });
        }
    } else if (type === "ssh" && sshKey) {
        await upsert("ssh-key", sshKey);
        passphrase ? await upsert("passphrase", passphrase) : await Credential.destroy({ where: { identityId, type: "passphrase" } });
        await Credential.destroy({ where: { identityId, type: "password" } });
    }
};

// `access` is who asks, see utils/credentialSources
module.exports.getIdentityCredentials = async (identityId, access) => {
    const identity = await Identity.findByPk(identityId);
    return identity ? sources[identity.source].read(identity, access) : {};
};

module.exports.listIdentities = async (accountId) => {
    const personal = await Identity.findAll({ where: { accountId, organizationId: null } });
    const orgIds = await getActiveOrgIds(accountId);
    const org = orgIds.length ? await Identity.findAll({ where: { organizationId: { [Op.in]: orgIds } } }) : [];

    const format = (i, scope) => ({ id: i.id, name: i.name, type: i.type, username: i.username, organizationId: i.organizationId, accountId: i.accountId, scope,
        source: i.source, sourceRef: i.sourceRef });
    return [...personal.map(i => format(i, 'personal')), ...org.map(i => format(i, 'organization'))];
};

// an identity whose password stays in Passbolt: it only names the entry there
const createPassboltIdentity = async (accountId, config) => {
    const sourceRef = passbolt.resourceIdOf(config.sourceRef);
    if (!sourceRef) return { code: 400, message: "The Passbolt entry is not valid; paste its address or ID" };
    if (!(await passbolt.serverSettings()).url) return { code: 409, message: "No Passbolt server is set up" };

    const identity = await Identity.create({ name: config.name, username: config.username, type: "password", source: "passbolt", sourceRef,
        accountId: config.organizationId ? null : accountId, organizationId: config.organizationId || null });
    logger.info("Identity created", { identityId: identity.id, name: identity.name, source: "passbolt" });
    stateBroadcaster.broadcast("IDENTITIES", { accountId, organizationId: config.organizationId });
    return identity;
};

module.exports.createIdentity = async (accountId, config, access) => {
    if (config.organizationId && !(await hasOrganizationAccess(accountId, config.organizationId))) {
        return { code: 403, message: "No access to this organization" };
    }
    if (config.organizationId && !(await hasRole(accountId, config.organizationId, "manager"))) return MANAGERS_ONLY;
    if (config.source === "passbolt") return createPassboltIdentity(accountId, config);

    // with a vault, personal credentials are sealed with its key
    const source = !config.organizationId && await vault.isEnabled(accountId) ? "vault" : "local";
    const locked = source === "vault" ? await vault.ensureUnlocked(access) : null;
    if (locked) return locked;

    const identity = await Identity.create({
        ...config, source, accountId: config.organizationId ? null : accountId, organizationId: config.organizationId || null,
        password: undefined, sshKey: undefined, passphrase: undefined,
    });
    await syncCredentials(identity, config.type, config, access);
    logger.info("Identity created", { identityId: identity.id, name: identity.name, scope: config.organizationId ? 'organization' : 'personal' });

    stateBroadcaster.broadcast("IDENTITIES", { accountId, organizationId: config.organizationId });

    return identity;
};

module.exports.deleteIdentity = async (accountId, identityId) => {
    const identity = await Identity.findByPk(identityId);
    const check = await validateAccess(accountId, identity, { manage: true });
    if (!check.valid) return check.error;

    await Credential.destroy({ where: { identityId } });
    await EntryIdentity.destroy({ where: { identityId } });
    await Identity.destroy({ where: { id: identityId, ...(identity.organizationId ? { organizationId: identity.organizationId } : { accountId }) } });
    logger.info("Identity deleted", { identityId, name: identity.name });

    stateBroadcaster.broadcast("IDENTITIES", { accountId, organizationId: identity.organizationId });

    return { success: true, identity: { id: identity.id, name: identity.name, type: identity.type, organizationId: identity.organizationId, accountId: identity.accountId } };
};

module.exports.updateIdentity = async (accountId, identityId, config, access) => {
    const identity = await Identity.findByPk(identityId);
    const check = await validateAccess(accountId, identity, { manage: true });
    if (!check.valid) return check.error;

    const { password, sshKey, passphrase, accountId: _, organizationId: __, source: ___, sourceRef, ...updateConfig } = config;
    if (identity.source === "passbolt") {
        if (sourceRef !== undefined) updateConfig.sourceRef = passbolt.resourceIdOf(sourceRef);
        if (updateConfig.sourceRef === null) return { code: 400, message: "The Passbolt entry is not valid; paste its address or ID" };
        updateConfig.type = "password";
    }
    const locked = identity.source === "vault" && (password || sshKey || passphrase) ? await vault.ensureUnlocked(access) : null;
    if (locked) return locked;
    await Identity.update(updateConfig, { where: { id: identityId, ...(identity.organizationId ? { organizationId: identity.organizationId } : { accountId }) } });

    if (identity.source !== "passbolt") await syncCredentials(identity, config.type || identity.type, { password, sshKey, passphrase }, access);
    logger.info("Identity updated", { identityId, name: identity.name });

    stateBroadcaster.broadcast("IDENTITIES", { accountId, organizationId: identity.organizationId });

    return { success: true, identity: { id: identity.id, name: identity.name, type: identity.type, organizationId: identity.organizationId, accountId: identity.accountId } };
};

module.exports.moveIdentityToOrganization = async (accountId, identityId, organizationId, access) => {
    const identity = await Identity.findByPk(identityId);
    if (!identity) return { code: 404, message: "Identity does not exist" };
    if (identity.accountId !== accountId) return { code: 403, message: "Can only move your own personal identities" };
    if (!(await hasOrganizationAccess(accountId, organizationId))) return { code: 403, message: "No access to this organization" };
    if (!(await hasRole(accountId, organizationId, "manager"))) return MANAGERS_ONLY;

    // a shared identity cannot depend on one member's vault: its secrets go back under the server key
    if (identity.source === "vault") {
        const locked = await vault.ensureUnlocked(access);
        if (locked) return locked;
        const secrets = await sources.vault.read(identity, access);
        for (const [type, secret] of Object.entries(secrets)) await upsertCredential({ id: identity.id, source: "local" }, type, secret);
    }
    await Identity.update({ accountId: null, organizationId, source: "local" }, { where: { id: identityId } });
    logger.info("Identity moved to organization", { identityId, name: identity.name, organizationId });

    stateBroadcaster.broadcast("IDENTITIES", { accountId, organizationId });

    return { success: true, identity: { id: identity.id, name: identity.name, type: identity.type, organizationId, accountId: null } };
};

module.exports.getIdentity = async (accountId, identityId) => {
    const identity = await Identity.findByPk(identityId);
    const check = await validateAccess(accountId, identity);
    return check.valid ? identity : check.error;
};
