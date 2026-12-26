module.exports = {
    async up(queryInterface, Sequelize) {
        const settings = await queryInterface.describeTable("system_settings");
        const add = async (name, type) => { if (!settings[name]) await queryInterface.addColumn("system_settings", name, { type, allowNull: true }); };
        await add("passboltUrl", Sequelize.STRING(2048));
        await add("passboltServerKey", Sequelize.TEXT);
        await add("passboltServerFingerprint", Sequelize.STRING);

        if ((await queryInterface.showAllTables()).includes("passbolt_accounts")) return;
        await queryInterface.createTable("passbolt_accounts", {
            accountId: { type: Sequelize.INTEGER, primaryKey: true, references: { model: "accounts", key: "id" }, onDelete: "CASCADE" },
            userId: { type: Sequelize.STRING, allowNull: false },
            keyFingerprint: { type: Sequelize.STRING, allowNull: false },
            secretEncrypted: { type: Sequelize.TEXT, allowNull: false },
            secretIV: { type: Sequelize.STRING, allowNull: false },
            secretAuthTag: { type: Sequelize.STRING, allowNull: false },
        });
    },
};
