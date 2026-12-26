const crypto = require("crypto");

// Sign-in tokens are stored as SHA-256 like API tokens. Existing rows are hashed in place, so nobody is signed out.
module.exports = {
    async up(queryInterface, Sequelize) {
        const columns = await queryInterface.describeTable("sessions");
        if (columns.tokenHash) return;

        await queryInterface.sequelize.transaction(async (transaction) => {
            // the plain statement: renameColumn of Sequelize rebuilds the whole table on SQLite
            await queryInterface.sequelize.query("ALTER TABLE sessions RENAME COLUMN token TO tokenHash", { transaction });
            const sessions = await queryInterface.sequelize.query("SELECT id, tokenHash FROM sessions",
                { type: queryInterface.sequelize.QueryTypes.SELECT, transaction });
            for (const { id, tokenHash } of sessions) {
                await queryInterface.sequelize.query("UPDATE sessions SET tokenHash = ? WHERE id = ?",
                    { replacements: [crypto.createHash("sha256").update(String(tokenHash)).digest("hex"), id], transaction });
            }
            await queryInterface.addIndex("sessions", ["tokenHash"], { unique: true, name: "sessions_token_hash", transaction });
        });
    },
};
