// A software passkey for tests: answers WebAuthn options the way a browser with a platform authenticator would
const crypto = require('crypto');

const b64url = (buffer) => Buffer.from(buffer).toString('base64url');
const sha256 = (data) => crypto.createHash('sha256').update(data).digest();

const cborBytes = (bytes) => Buffer.concat([
    bytes.length < 24 ? Buffer.from([0x40 + bytes.length])
        : bytes.length < 256 ? Buffer.from([0x58, bytes.length]) : Buffer.from([0x59, bytes.length >> 8, bytes.length & 0xff]),
    bytes]);
const cborText = (text) => Buffer.concat([Buffer.from([0x60 + text.length]), Buffer.from(text)]);

const createPasskey = ({ userVerification = true } = {}) => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
    const { x, y } = publicKey.export({ format: 'jwk' });
    const id = crypto.randomBytes(16);
    let counter = 0;

    // COSE key: kty EC2, alg ES256, crv P-256, x, y
    const coseKey = Buffer.concat([Buffer.from([0xa5, 0x01, 0x02, 0x03, 0x26, 0x20, 0x01, 0x21]),
        cborBytes(Buffer.from(x, 'base64url')), Buffer.from([0x22]), cborBytes(Buffer.from(y, 'base64url'))]);

    const clientData = (type, challenge, origin) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
    const authenticatorData = (rpId, attested) => {
        const counterBytes = Buffer.alloc(4);
        counterBytes.writeUInt32BE(counter);
        const idLength = Buffer.alloc(2);
        idLength.writeUInt16BE(id.length);
        return Buffer.concat([sha256(rpId), Buffer.from([0x01 | (userVerification ? 0x04 : 0) | (attested ? 0x40 : 0)]), counterBytes,
            ...(attested ? [Buffer.alloc(16), idLength, id, coseKey] : [])]);
    };
    const envelope = (response) => ({ id: b64url(id), rawId: b64url(id), type: 'public-key', response,
        clientExtensionResults: {}, authenticatorAttachment: 'platform' });

    return {
        id: b64url(id),
        create(options, origin) {
            const attestationObject = Buffer.concat([Buffer.from([0xa3]), cborText('fmt'), cborText('none'),
                cborText('attStmt'), Buffer.from([0xa0]), cborText('authData'), cborBytes(authenticatorData(options.rp.id, true))]);
            return envelope({ clientDataJSON: b64url(clientData('webauthn.create', options.challenge, origin)),
                attestationObject: b64url(attestationObject), transports: ['internal'] });
        },
        get(options, origin) {
            const clientDataJSON = clientData('webauthn.get', options.challenge, origin);
            const authData = authenticatorData(options.rpId, false);
            const signature = crypto.sign('sha256', Buffer.concat([authData, sha256(clientDataJSON)]), privateKey);
            return envelope({ clientDataJSON: b64url(clientDataJSON), authenticatorData: b64url(authData), signature: b64url(signature) });
        },
    };
};

module.exports = { createPasskey };
