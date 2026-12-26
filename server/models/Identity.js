const Sequelize = require("sequelize");
const db = require("../utils/database");

module.exports = db.define(
    "identities",
    {
        organizationId: {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: {
                model: "organizations",
                key: "id",
            },
            onDelete: "CASCADE",
        },
        accountId: {
            type: Sequelize.INTEGER,
            allowNull: true,
            references: {
                model: "accounts",
                key: "id",
            },
            onDelete: "CASCADE",
        },
        name: {
            type: Sequelize.STRING,
            allowNull: false,
        },
        type: {
            type: Sequelize.STRING,
            allowNull: false,
        },
        username: {
            type: Sequelize.STRING,
            allowNull: true,
        },
        // where the secrets come from: "local" (server key), "vault" (the owner's vault key) or an external source
        source: {
            type: Sequelize.STRING,
            allowNull: false,
            defaultValue: "local",
        },
        sourceRef: {
            type: Sequelize.STRING,
            allowNull: true,
        },
    },
    {
        freezeTableName: true,
        timestamps: true,
    }
);
