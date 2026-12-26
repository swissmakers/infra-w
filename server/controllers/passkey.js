const { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } = require("@simplewebauthn/server");
const Account = require("../models/Account");
const Passkey = require("../models/Passkey");
const VaultKey = require("../models/VaultKey");
const { createSignInSession, refuseLockedAccount } = require("../utils/sessionAuth");
const logger = require("../utils/logger");
const { getDisplayName } = require("../utils/displayName");

const rpName = "INFRA-W";
const challengeStore = new Map();
const CHALLENGE_TTL = 5 * 60 * 1000;

const storeChallenge = (challenge, data = {}) => {
    for (const [key, entry] of challengeStore.entries()) {
        if (Date.now() - entry.timestamp > CHALLENGE_TTL) challengeStore.delete(key);
    }
    challengeStore.set(challenge, { timestamp: Date.now(), ...data });
};

const consumeChallenge = (challenge) => {
    const entry = challengeStore.get(challenge);
    if (!entry || Date.now() - entry.timestamp > CHALLENGE_TTL) {
        challengeStore.delete(challenge);
        return null;
    }
    challengeStore.delete(challenge);
    return entry;
};

const toBase64url = (uint8Array) => Buffer.from(uint8Array).toString("base64url");
const fromBase64url = (base64url) => new Uint8Array(Buffer.from(base64url, "base64url"));

const ORIGIN_REQUIRED = { code: 400, message: "Passkeys can only be used from the INFRA-W web page" };

// the browser sets this header itself, a page cannot choose it
const requestOrigin = (req) => {
    const origin = req.header("origin");
    return origin && URL.canParse(origin) ? new URL(origin) : null;
};

module.exports.generateRegistrationOptions = async (req, accountId) => {
    const origin = requestOrigin(req);
    if (!origin) return ORIGIN_REQUIRED;

    const account = await Account.findByPk(accountId);
    if (!account) return { code: 404, message: "Account not found" };

    const existingPasskeys = await Passkey.findAll({ where: { accountId } });

    const options = await generateRegistrationOptions({
        rpName,
        rpID: origin.hostname,
        userID: Buffer.from(account.id.toString()),
        userName: account.username,
        userDisplayName: getDisplayName(account),
        attestationType: "none",
        excludeCredentials: existingPasskeys.map(p => ({
            id: p.credentialId,
            type: "public-key",
            transports: p.transports ? JSON.parse(p.transports) : undefined,
        })),
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
    });

    storeChallenge(options.challenge, { type: "registration", accountId });
    return options;
};

module.exports.verifyRegistration = async (req, accountId, response, passkeyName) => {
    const origin = requestOrigin(req);
    if (!origin) return ORIGIN_REQUIRED;

    const account = await Account.findByPk(accountId);
    if (!account) return { code: 404, message: "Account not found" };

    const clientData = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString());
    const challengeEntry = consumeChallenge(clientData.challenge);

    if (!challengeEntry || challengeEntry.type !== "registration" || challengeEntry.accountId !== accountId) {
        return { code: 400, message: "No valid registration challenge found" };
    }

    try {
        const verification = await verifyRegistrationResponse({
            response,
            expectedChallenge: clientData.challenge,
            expectedOrigin: origin.origin,
            expectedRPID: origin.hostname,
        });

        if (!verification.verified || !verification.registrationInfo) {
            return { code: 400, message: "Registration verification failed" };
        }

        const { credential, credentialDeviceType, credentialBackedUp } = verification.registrationInfo;

        await Passkey.create({
            credentialId: credential.id,
            credentialPublicKey: toBase64url(credential.publicKey),
            counter: credential.counter,
            credentialDeviceType,
            credentialBackedUp,
            transports: response.response.transports ? JSON.stringify(response.response.transports) : null,
            accountId,
            name: passkeyName || "Passkey",
        });

        logger.system(`Passkey registered for user ${account.username}`, { accountId });
        return { verified: true };
    } catch (error) {
        logger.error(`Passkey registration failed: ${error.message}`, { accountId });
        return { code: 400, message: error.message || "Registration verification failed" };
    }
};

module.exports.generateAuthenticationOptions = async (req) => {
    const origin = requestOrigin(req);
    if (!origin) return ORIGIN_REQUIRED;

    const options = await generateAuthenticationOptions({ rpID: origin.hostname, userVerification: "required" });
    storeChallenge(options.challenge, { type: "authentication" });
    return options;
};

module.exports.verifyAuthentication = async (req, response, user) => {
    const origin = requestOrigin(req);
    if (!origin) return ORIGIN_REQUIRED;

    try {
        const passkey = await Passkey.findOne({ where: { credentialId: response.id } });
        if (!passkey) {
            logger.warn("Sign-in with a passkey that is not registered", { ip: user.ip });
            return { code: 206, message: "This passkey is not registered" };
        }

        const account = await Account.findByPk(passkey.accountId);
        if (!account) return { code: 404, message: "Account not found" };

        const clientData = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString());
        const challengeEntry = consumeChallenge(clientData.challenge);

        if (!challengeEntry || challengeEntry.type !== "authentication") {
            return { code: 400, message: "No valid authentication challenge found" };
        }

        const verification = await verifyAuthenticationResponse({
            response,
            expectedChallenge: clientData.challenge,
            expectedOrigin: origin.origin,
            expectedRPID: origin.hostname,
            credential: {
                id: passkey.credentialId,
                publicKey: fromBase64url(passkey.credentialPublicKey),
                counter: passkey.counter,
                transports: passkey.transports ? JSON.parse(passkey.transports) : undefined,
            },
        });

        if (!verification.verified) return { code: 401, message: "Authentication verification failed" };

        await Passkey.update({ counter: verification.authenticationInfo.newCounter }, { where: { id: passkey.id } });

        const locked = await refuseLockedAccount(account, { ip: user.ip, userAgent: user.userAgent, method: "passkey" });
        if (locked) return locked;

        const session = await createSignInSession(account, { ip: user.ip, userAgent: user.userAgent, method: "passkey" });

        return { verified: true, token: session.token };
    } catch (error) {
        logger.error(`Passkey authentication failed: ${error.message}`);
        return { code: 401, message: error.message || "Authentication verification failed" };
    }
};

module.exports.listPasskeys = async (accountId) => {
    return await Passkey.findAll({
        where: { accountId },
        attributes: ["id", "name", "createdAt"],
        order: [["createdAt", "DESC"]],
    });
};

module.exports.deletePasskey = async (accountId, passkeyId) => {
    const passkey = await Passkey.findOne({ where: { id: passkeyId, accountId } });
    if (!passkey) return { code: 404, message: "Passkey not found" };

    await VaultKey.destroy({ where: { passkeyId } });
    await Passkey.destroy({ where: { id: passkeyId } });
    const account = await Account.findByPk(accountId);
    logger.system(`Passkey deleted for user ${account?.username}`, { accountId, passkeyId });
    return { deleted: true };
};

module.exports.renamePasskey = async (accountId, passkeyId, name) => {
    const passkey = await Passkey.findOne({ where: { id: passkeyId, accountId } });
    if (!passkey) return { code: 404, message: "Passkey not found" };

    await Passkey.update({ name }, { where: { id: passkeyId } });
    return { renamed: true };
};
