module.exports = {
    async up(queryInterface, Sequelize) {
        if ((await queryInterface.showAllTables()).includes("vault_keys")) return;
        await queryInterface.createTable("vault_keys", {
            id: { type: Sequelize.INTEGER, primaryKey: true, autoIncrement: true },
            accountId: { type: Sequelize.INTEGER, allowNull: false, references: { model: "accounts", key: "id" }, onDelete: "CASCADE" },
            kind: { type: Sequelize.STRING, allowNull: false },
            passkeyId: { type: Sequelize.INTEGER, allowNull: true, references: { model: "passkeys", key: "id" }, onDelete: "CASCADE" },
            wrappedEncrypted: { type: Sequelize.TEXT, allowNull: false },
            wrappedIV: { type: Sequelize.STRING, allowNull: false },
            wrappedAuthTag: { type: Sequelize.STRING, allowNull: false },
            kdfSalt: { type: Sequelize.STRING, allowNull: true },
            kdfIterations: { type: Sequelize.INTEGER, allowNull: true },
            createdAt: { type: Sequelize.DATE, allowNull: false },
        });
        await queryInterface.addIndex("vault_keys", ["accountId"]);
    },
};
