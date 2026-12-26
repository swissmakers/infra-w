import { base64URLStringToBuffer, bufferToBase64URLString, startAuthentication } from "@simplewebauthn/browser";

const PASSPHRASE_ITERATIONS = 600000;

export const MIN_PASSPHRASE_LENGTH = 12;

// WebCrypto exists only on HTTPS and localhost, like passkeys
export const vaultSupported = () => Boolean(globalThis.crypto?.subtle);

export const newPassphraseDerivation = () =>
    ({ salt: bufferToBase64URLString(crypto.getRandomValues(new Uint8Array(16)).buffer), iterations: PASSPHRASE_ITERATIONS });

// The key that wraps the vault key. The server gets this, never the passphrase.
export const passphraseKey = async (passphrase, { salt, iterations }) => {
    const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveBits"]);
    const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: base64URLStringToBuffer(salt), iterations }, material, 256);
    return bufferToBase64URLString(bits);
};

// One value for every passkey: sign-in does not know the account yet, and each passkey answers it with its own secret.
const PRF_INPUT = new TextEncoder().encode("infra-w vault v1");
const PRF_KEY_INFO = new TextEncoder().encode("infra-w vault kek v1");

// asks the passkey used in this ceremony for its secret (WebAuthn PRF extension)
export const withVaultKeyRequest = (optionsJSON) =>
    ({ ...optionsJSON, extensions: { ...optionsJSON.extensions, prf: { eval: { first: PRF_INPUT } } } });

// Takes the passkey's secret out of the response, so it is not posted anywhere, and returns the key derived from it.
// null when this passkey or browser has no such secret.
export const takeVaultKey = async (response) => {
    const secret = response.clientExtensionResults?.prf?.results?.first;
    delete response.clientExtensionResults?.prf;
    if (!secret) return null;
    const material = await crypto.subtle.importKey("raw", secret, "HKDF", false, ["deriveBits"]);
    return bufferToBase64URLString(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: new Uint8Array(), info: PRF_KEY_INFO }, material, 256));
};

// One touch of one of the given passkeys, only to get its vault key: the answer goes nowhere, the key is the proof.
export const passkeyVaultKey = async (credentialIds) => {
    const response = await startAuthentication({ optionsJSON: withVaultKeyRequest({
        challenge: bufferToBase64URLString(crypto.getRandomValues(new Uint8Array(32)).buffer),
        rpId: window.location.hostname,
        userVerification: "required",
        allowCredentials: credentialIds.map(id => ({ id, type: "public-key" })),
    }) });
    const kek = await takeVaultKey(response);
    return kek && { credentialId: response.id, kek };
};
