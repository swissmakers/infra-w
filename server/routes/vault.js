const { Router } = require("express");
const rateLimit = require("express-rate-limit");
const { authenticate, requireBrowserSession, refuseImpersonation, accessOf } = require("../middlewares/auth");
const { validateSchema } = require("../utils/schema");
const { sendFailure } = require("../utils/error");
const vault = require("../utils/vault");
const passbolt = require("../utils/passbolt");
const { auditRequest, AUDIT_ACTIONS, RESOURCE_TYPES } = require("../controllers/audit");
const { vaultEnableValidation, vaultUnlockValidation, vaultKeyValidation, passboltLinkValidation } = require("../validations/vault");

const app = Router();
app.use(authenticate, requireBrowserSession, refuseImpersonation);

const audit = (req, action, details) => auditRequest(req, { action, resource: RESOURCE_TYPES.ACCOUNT, resourceId: req.user.id, details });
const changed = (req, change) => audit(req, AUDIT_ACTIONS.VAULT_CHANGE, { change });

// wrong passphrases; a correct unlock does not count
const unlockLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    keyGenerator: req => `vault-${req.user.id}`,
    message: { code: 429, message: "Too many attempts to unlock the vault. Try again later." },
});

/**
 * GET /vault
 * @summary Vault Status
 * @description Whether the account's credential vault is set up and unlocked for this sign-in session, how its recovery passphrase is derived, and which passkeys unlock it.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Vault status
 */
app.get("/", async (req, res) => res.json({ ...await vault.status(accessOf(req)), passbolt: await passbolt.status(req.user.id) }));

/**
 * POST /vault
 * @summary Set Up Vault
 * @description Creates the vault with a recovery passphrase and moves the account's personal credentials into it. The browser sends the key derived from the passphrase, never the passphrase.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Vault set up and unlocked
 * @return {object} 409 - The vault is already set up
 */
app.post("/", async (req, res) => {
    if (validateSchema(res, vaultEnableValidation, req.body)) return;
    const error = await vault.enable(accessOf(req), req.body);
    if (error) return sendFailure(res, error);
    await changed(req, "enabled");
    res.json({ success: true });
});

/**
 * POST /vault/unlock
 * @summary Unlock Vault
 * @description Unlocks the vault for this sign-in session with the key derived from the recovery passphrase or from a passkey. `{ "cancel": true }` declines a pending unlock request.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Vault unlocked
 * @return {object} 401 - Wrong passphrase or passkey
 */
app.post("/unlock", unlockLimiter, async (req, res) => {
    if (validateSchema(res, vaultUnlockValidation, req.body)) return;
    if (req.body.cancel) {
        vault.cancelUnlock(accessOf(req));
        return res.json({ success: true });
    }

    const method = req.body.credentialId ? "passkey" : "passphrase";
    const error = await vault.unlock(accessOf(req), req.body);
    if (error) {
        if (error.code === 401) await audit(req, AUDIT_ACTIONS.VAULT_UNLOCK_FAILED, { method });
        return sendFailure(res, error);
    }
    await audit(req, AUDIT_ACTIONS.VAULT_UNLOCK, { method });
    res.json({ success: true });
});

/**
 * POST /vault/lock
 * @summary Lock Vault
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Vault locked for this sign-in session
 */
app.post("/lock", (req, res) => {
    vault.lock(req.session.id);
    res.json({ success: true });
});

/**
 * PUT /vault/keys
 * @summary Add Passkey Or Change Passphrase
 * @description With `credentialId`, lets that passkey unlock the vault; without, replaces the recovery passphrase. The vault has to be unlocked.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Key stored
 * @return {object} 423 - The vault is locked
 */
app.put("/keys", async (req, res) => {
    if (validateSchema(res, vaultKeyValidation, req.body)) return;
    const error = await vault.setKey(accessOf(req), req.body);
    if (error) return sendFailure(res, error);
    await changed(req, req.body.credentialId ? "passkey_added" : "passphrase_changed");
    res.json({ success: true });
});

/**
 * DELETE /vault/keys/{passkeyId}
 * @summary Stop A Passkey From Unlocking The Vault
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Removed
 */
app.delete("/keys/:passkeyId", async (req, res) => {
    const error = await vault.removePasskey(accessOf(req), Number(req.params.passkeyId));
    if (error) return sendFailure(res, error);
    await changed(req, "passkey_removed");
    res.json({ success: true });
});

/**
 * DELETE /vault
 * @summary Turn Off Vault
 * @description Moves the personal credentials back under the server key and removes the vault. The vault has to be unlocked.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Vault removed
 * @return {object} 423 - The vault is locked
 */
app.delete("/", async (req, res) => {
    const error = await vault.disable(accessOf(req));
    if (error) return sendFailure(res, error);
    // its key was sealed with the vault that is gone now
    await passbolt.unlink(req.user.id);
    await changed(req, "disabled");
    res.json({ success: true });
});

/**
 * POST /vault/reset
 * @summary Reset A Vault That Cannot Be Opened
 * @description For a lost passphrase: removes the vault and the secrets stored in it. The identities stay and need their passwords and keys again.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Vault removed
 */
app.post("/reset", async (req, res) => {
    await vault.reset(accessOf(req));
    await passbolt.unlink(req.user.id);
    await changed(req, "reset");
    res.json({ success: true });
});

/**
 * PUT /vault/passbolt
 * @summary Link Passbolt Account
 * @description Stores the user's Passbolt private key and its passphrase in the vault after signing in to Passbolt with them. The vault has to be unlocked.
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Linked
 * @return {object} 400 - The key or its passphrase is not valid
 * @return {object} 423 - The vault is locked
 * @return {object} 502 - Passbolt refused the sign-in or is not reachable
 */
app.put("/passbolt", async (req, res) => {
    if (validateSchema(res, passboltLinkValidation, req.body)) return;
    const error = await passbolt.link(accessOf(req), req.body);
    if (error) return sendFailure(res, error);
    await changed(req, "passbolt_linked");
    res.json({ success: true });
});

/**
 * DELETE /vault/passbolt
 * @summary Unlink Passbolt Account
 * @tags Vault
 * @security BearerAuth
 * @return {object} 200 - Unlinked
 */
app.delete("/passbolt", async (req, res) => {
    await passbolt.unlink(req.user.id);
    await changed(req, "passbolt_unlinked");
    res.json({ success: true });
});

module.exports = app;
