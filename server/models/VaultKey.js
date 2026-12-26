const Sequelize = require("sequelize");
const db = require("../utils/database");

// One row per way to open an account's vault: its recovery passphrase, and each passkey that can unlock it.
// `wrapped*` hold the vault key, encrypted with the key derived from that passphrase or passkey.
module.exports = db.define("vault_keys", {
    accountId: {
        type: Sequelize.INTEGER,
        allowNull: false,
        references: { model: "accounts", key: "id" },
        onDelete: "CASCADE",
    },
    kind: {
        type: Sequelize.STRING,
        allowNull: false,
    },
    passkeyId: {
        type: Sequelize.INTEGER,
        allowNull: true,
        references: { model: "passkeys", key: "id" },
        onDelete: "CASCADE",
    },
    wrappedEncrypted: {
        type: Sequelize.TEXT,
        allowNull: false,
    },
    wrappedIV: {
        type: Sequelize.STRING,
        allowNull: false,
    },
    wrappedAuthTag: {
        type: Sequelize.STRING,
        allowNull: false,
    },
    kdfSalt: {
        type: Sequelize.STRING,
        allowNull: true,
    },
    kdfIterations: {
        type: Sequelize.INTEGER,
        allowNull: true,
    },
    createdAt: {
        type: Sequelize.DATE,
        defaultValue: Sequelize.NOW,
    },
}, { freezeTableName: true, timestamps: false });
