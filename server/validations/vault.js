const Joi = require("joi");

// a 32-byte key derived in the browser, as base64url
const key = Joi.string().pattern(/^[A-Za-z0-9_-]{43}$/).required();
const passphraseDerivation = {
    salt: Joi.string().pattern(/^[A-Za-z0-9_-]{22,64}$/).required(),
    iterations: Joi.number().integer().min(600000).max(10000000).required(),
};
const credentialId = Joi.string().max(1024).required();

module.exports.vaultEnableValidation = Joi.object({ kek: key, ...passphraseDerivation });

module.exports.vaultUnlockValidation = Joi.alternatives().try(
    Joi.object({ cancel: Joi.boolean().valid(true).required() }),
    Joi.object({ kek: key, credentialId: credentialId.optional() }),
);

module.exports.vaultKeyValidation = Joi.alternatives().try(
    Joi.object({ kek: key, credentialId }),
    Joi.object({ kek: key, ...passphraseDerivation }),
);

module.exports.passboltLinkValidation = Joi.object({
    userId: Joi.string().max(512).required(),
    privateKey: Joi.string().max(100000).required(),
    passphrase: Joi.string().max(1024).allow("").optional(),
});
