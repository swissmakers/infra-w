const Joi = require('joi');

module.exports.passkeyRenameValidation = Joi.object({
    name: Joi.string().min(1).max(50).required(),
});

module.exports.passkeyRegistrationValidation = Joi.object({
    response: Joi.object().required(),
    name: Joi.string().min(1).max(50).default("Passkey"),
});

module.exports.passkeyAuthenticationValidation = Joi.object({
    response: Joi.object().required(),
});
