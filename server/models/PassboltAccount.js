const Sequelize = require("sequelize");
const db = require("../utils/database");

// The Passbolt account an INFRA-W account signs in with. `secret*` hold its private key and passphrase,
// sealed with the account's vault key and then encrypted with the server key.
module.exports = db.define("passbolt_accounts", {
    accountId: {
        type: Sequelize.INTEGER,
        primaryKey: true,
        references: { model: "accounts", key: "id" },
        onDelete: "CASCADE",
    },
    userId: {
        type: Sequelize.STRING,
        allowNull: false,
    },
    keyFingerprint: {
        type: Sequelize.STRING,
        allowNull: false,
    },
    secretEncrypted: {
        type: Sequelize.TEXT,
        allowNull: false,
    },
    secretIV: {
        type: Sequelize.STRING,
        allowNull: false,
    },
    secretAuthTag: {
        type: Sequelize.STRING,
        allowNull: false,
    },
}, { freezeTableName: true, timestamps: false });
