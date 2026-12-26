const { encrypt } = require("../utils/encryption");

module.exports = {
    async up(queryInterface, Sequelize) {
        const columns = await queryInterface.describeTable("accounts");

        await queryInterface.sequelize.transaction(async (transaction) => {
            const add = async (name, type) => { if (!columns[name]) await queryInterface.addColumn("accounts", name, { type, allowNull: true }, { transaction }); };
            await add("totpSecretEncrypted", Sequelize.TEXT);
            await add("totpSecretIV", Sequelize.STRING);
            await add("totpSecretAuthTag", Sequelize.STRING);
            if (!columns.totpSecret) return;

            const accounts = await queryInterface.sequelize.query("SELECT id, totpSecret FROM accounts WHERE totpSecret IS NOT NULL",
                { type: queryInterface.sequelize.QueryTypes.SELECT, transaction });
            for (const { id, totpSecret } of accounts) {
                const { encrypted, iv, authTag } = encrypt(totpSecret);
                await queryInterface.sequelize.query("UPDATE accounts SET totpSecretEncrypted = ?, totpSecretIV = ?, totpSecretAuthTag = ? WHERE id = ?",
                    { replacements: [encrypted, iv, authTag, id], transaction });
            }
            // the plain statement: removeColumn of Sequelize rebuilds the table on SQLite, which would cascade to the rows that reference accounts
            await queryInterface.sequelize.query("ALTER TABLE accounts DROP COLUMN totpSecret", { transaction });
        });
    },
};
