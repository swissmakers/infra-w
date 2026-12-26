module.exports = {
    async up(queryInterface, Sequelize) {
        const columns = await queryInterface.describeTable("identities");
        if (!columns.source) await queryInterface.addColumn("identities", "source", { type: Sequelize.STRING, allowNull: false, defaultValue: "local" });
        if (!columns.sourceRef) await queryInterface.addColumn("identities", "sourceRef", { type: Sequelize.STRING, allowNull: true });
    },
};
