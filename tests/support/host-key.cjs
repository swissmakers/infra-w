const { utils } = require('ssh2');

// about one in 300 keys that ssh2 generates cannot be read by ssh2 itself
const createHostKey = () => {
    for (;;) {
        const key = utils.generateKeyPairSync('ed25519').private;
        if (!(utils.parseKey(key) instanceof Error)) return key;
    }
};

module.exports = { createHostKey };
