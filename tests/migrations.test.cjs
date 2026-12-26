require('./support/isolate.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize } = require('sequelize');

test('all schema migrations run and are idempotent on current SQLite/Sequelize', async t => {
    const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    t.after(() => db.close());
    require.cache[require.resolve('../server/utils/database')] = { exports: db };
    process.env.ENCRYPTION_KEY = '1'.repeat(64);
    const MigrationRunner = require('../server/utils/migrationRunner');
    const runner = new MigrationRunner();
    await runner.runMigrations();
    const migrations = await runner.getExecutedMigrations();
    assert.equal(migrations.length, (await runner.getMigrationFiles()).length);
    await runner.runMigrations();
    assert.deepEqual(await runner.getExecutedMigrations(), migrations);
    const tables = await db.getQueryInterface().showAllTables();
    assert.ok(!tables.includes('device_codes'));
    for (const table of ['entries', 'audit_logs', 'integrations']) assert.ok(tables.includes(table));
    assert.ok((await db.getQueryInterface().describeTable('accounts')).disabled, 'accounts can be locked');
    for (const table of ['host_keys', 'api_tokens', 'vault_keys', 'passbolt_accounts']) assert.ok(tables.includes(table), table);
    assert.ok((await db.getQueryInterface().describeTable('identities')).source, 'identities name the source of their secrets');
    const settings = await db.getQueryInterface().describeTable('system_settings');
    assert.ok(settings.webhookUrl && settings.webhookSecretEncrypted, 'webhook notification settings');
    assert.ok(settings.passboltUrl && settings.passboltServerKey, 'Passbolt server settings');
    assert.ok((await db.getQueryInterface().describeTable('oidc_providers')).organizationGroups, 'OIDC group mapping');
    const sessions = await db.getQueryInterface().describeTable('sessions');
    assert.ok(sessions.tokenHash && !sessions.token, 'sign-in tokens are stored as hashes');
    const accounts = await db.getQueryInterface().describeTable('accounts');
    assert.ok(accounts.totpSecretEncrypted && !accounts.totpSecret, 'TOTP secrets are stored encrypted');
});

test('existing sign-ins and TOTP secrets survive the move to hashed tokens and encrypted secrets', async t => {
    const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false });
    t.after(() => db.close());
    process.env.ENCRYPTION_KEY = '1'.repeat(64);
    const queryInterface = db.getQueryInterface();
    await db.query('PRAGMA foreign_keys = ON');
    await db.query('CREATE TABLE accounts (id INTEGER PRIMARY KEY, username VARCHAR(255), totpEnabled TINYINT(1), totpSecret VARCHAR(255))');
    await db.query('CREATE TABLE sessions (id INTEGER PRIMARY KEY, accountId INTEGER REFERENCES accounts (id) ON DELETE CASCADE, token VARCHAR(255))');
    await db.query("INSERT INTO accounts VALUES (1, 'alice', 1, 'JBSWY3DPEHPK3PXP'), (2, 'bob', 0, NULL)");
    await db.query("INSERT INTO sessions VALUES (1, 1, 'plain-token-of-alice')");

    const hashTokens = require('../server/migrations/0045-hash-session-tokens');
    const encryptSecrets = require('../server/migrations/0046-encrypt-totp-secrets');
    for (let run = 0; run < 2; run++) {
        await hashTokens.up(queryInterface, Sequelize);
        await encryptSecrets.up(queryInterface, Sequelize);
    }

    const { hashToken } = require('../server/utils/apiTokens');
    const { totpSecretOf } = require('../server/utils/totp');
    const [[session]] = await db.query('SELECT * FROM sessions');
    assert.deepEqual(session, { id: 1, accountId: 1, tokenHash: hashToken('plain-token-of-alice') }, 'the row is kept, the token hashed once');
    const [accounts] = await db.query('SELECT * FROM accounts ORDER BY id');
    assert.equal(accounts[0].totpSecret, undefined);
    assert.equal(totpSecretOf(accounts[0]), 'JBSWY3DPEHPK3PXP');
    assert.notEqual(accounts[0].totpSecretEncrypted, 'JBSWY3DPEHPK3PXP');
    assert.equal(accounts[1].totpSecretEncrypted, null);
});
