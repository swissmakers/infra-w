import { browserSupportsWebAuthn, sendSignal, startAuthentication, startRegistration } from "@simplewebauthn/browser";
import { postRequest, putRequest, request, sessionRequest } from "@/common/utils/RequestUtil.js";
import { takeVaultKey, vaultSupported, withVaultKeyRequest } from "@/common/utils/vaultKeys.js";

const UNKNOWN_PASSKEY = 206;
const WRONG_SITE_CODES = ["ERROR_INVALID_DOMAIN", "ERROR_INVALID_RP_ID"];

// key under common.passkeyErrors, or null when the caller's general message fits best
export const passkeyErrorKey = (error, ceremony) => {
    if (!browserSupportsWebAuthn()) return "unsupported";
    if (error?.code === UNKNOWN_PASSKEY) return "unknown";
    if (error?.code === "ERROR_AUTHENTICATOR_PREVIOUSLY_REGISTERED") return "alreadyRegistered";
    if (WRONG_SITE_CODES.includes(error?.code) || error?.name === "SecurityError") return "insecure";
    if (error?.name === "NotAllowedError" || error?.name === "AbortError") return `${ceremony}Cancelled`;
    return null;
};

export const registrationErrorKey = (error) => {
    const key = passkeyErrorKey(error, "register");
    return key ? `common.passkeyErrors.${key}` : "settings.account.passkeys.registerError";
};

const withVaultKey = (optionsJSON) => (vaultSupported() ? withVaultKeyRequest(optionsJSON) : optionsJSON);

export const registerPasskey = async (name) => {
    const optionsJSON = await postRequest("accounts/passkeys/register/options");
    const response = await startRegistration({ optionsJSON: withVaultKey(optionsJSON) });
    const kek = await takeVaultKey(response);
    await postRequest("accounts/passkeys/register/verify", { response, name });
    // with an open vault the new passkey unlocks it from now on; otherwise that is offered on the vault page
    if (kek) await putRequest("vault/keys", { credentialId: response.id, kek }).catch(() => {});
};

// signs in; a passkey that unlocks the account's vault opens it with the same touch
export const signInWithPasskey = async () => {
    const optionsJSON = await request("auth/passkey/options", "POST");
    const response = await startAuthentication({ optionsJSON: withVaultKey(optionsJSON) });
    const kek = await takeVaultKey(response);
    try {
        const { token } = await request("auth/passkey/verify", "POST", { response });
        if (kek) await sessionRequest("vault/unlock", "POST", token, { credentialId: response.id, kek }).catch(() => {});
        return token;
    } catch (error) {
        // the device stops offering a passkey the server no longer has
        if (error.code === UNKNOWN_PASSKEY) {
            sendSignal({ signalName: "unknownCredential", rpID: window.location.hostname, credentialID: response.id }).catch(() => {});
        }
        throw error;
    }
};
