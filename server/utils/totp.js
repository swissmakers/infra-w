const speakeasy = require("speakeasy");
const { encrypt, decrypt } = require("./encryption");

// the columns of a fresh secret, for a new account and after a reset
const newTotpSecret = () => {
    const { encrypted, iv, authTag } = encrypt(speakeasy.generateSecret().base32);
    return { totpSecretEncrypted: encrypted, totpSecretIV: iv, totpSecretAuthTag: authTag };
};

const totpSecretOf = (account) => decrypt(account.totpSecretEncrypted, account.totpSecretIV, account.totpSecretAuthTag) || "";

const isValidTotpCode = (account, code) => speakeasy.totp.verify({ secret: totpSecretOf(account), encoding: "base32", token: String(code) });

const verifyAccountTotp = (account, code) => {
    if (!account.totpEnabled) return null;
    if (!code) return { code: 202, message: "TOTP is required for this account" };
    if (!isValidTotpCode(account, code)) return { code: 203, message: "Your provided code is invalid or has expired." };
    return null;
};

module.exports = { newTotpSecret, totpSecretOf, isValidTotpCode, verifyAccountTotp };
