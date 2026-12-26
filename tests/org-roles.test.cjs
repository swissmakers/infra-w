require('./support/isolate.cjs');
const { test, before } = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize } = require('sequelize');

const db = new Sequelize({ dialect: 'sqlite', storage: ':memory:', logging: false, query: { raw: true } });
require.cache[require.resolve('../server/utils/database')] = { exports: db };
process.env.ENCRYPTION_KEY = '8'.repeat(64);

require('../server/models/Integration');
require('../server/models/Tag');
const [Account, Organization, OrganizationMember, Snippet, Identity, Folder, Entry] =
    ['Account', 'Organization', 'OrganizationMember', 'Snippet', 'Identity', 'Folder', 'Entry'].map(name => require(`../server/models/${name}`));
const orgs = require('../server/controllers/organization');
const identities = require('../server/controllers/identity');

const ORG = 1;
const [OWNER, MANAGER, MEMBER, NEWCOMER] = [1, 2, 3, 4];
const role = async accountId => (await OrganizationMember.findOne({ where: { organizationId: ORG, accountId } }))?.role;

before(async () => {
    await db.sync();
    for (const id of [OWNER, MANAGER, MEMBER, NEWCOMER, 5]) await Account.create({ id, username: `user${id}`, firstName: 'U', lastName: `${id}`, password: 'x' });
    await Organization.create({ id: ORG, name: 'Ops' });
    const join = (accountId, memberRole, createdAt) => OrganizationMember.create({ organizationId: ORG, accountId, role: memberRole, status: 'active', invitedBy: OWNER, createdAt });
    await join(OWNER, 'owner'); await join(MANAGER, 'manager', new Date(Date.now() + 1000)); await join(MEMBER, 'member', new Date(Date.now() - 1000));
});

test('managers invite and remove members; only the owner changes roles and removes managers', async () => {
    assert.equal((await orgs.inviteUser(MEMBER, ORG, 'user4')).code, 403, 'members cannot invite');
    assert.deepEqual(await orgs.inviteUser(MANAGER, ORG, 'user4'), { success: true, message: 'Invitation sent successfully' });
    assert.equal((await orgs.removeMember(MANAGER, ORG, OWNER)).code, 403);
    assert.equal((await orgs.setMemberRole(MANAGER, ORG, MEMBER, 'manager')).code, 403);
    assert.equal((await orgs.removeMember(MANAGER, ORG, NEWCOMER)).success, true, 'a pending invitation can be withdrawn');

    assert.equal((await orgs.setMemberRole(OWNER, ORG, MEMBER, 'manager')).previousRole, 'member');
    assert.equal((await orgs.removeMember(MANAGER, ORG, MEMBER)).code, 403, 'managers cannot remove managers');
    await orgs.setMemberRole(OWNER, ORG, MEMBER, 'member');
    assert.equal((await orgs.updateOrganization(MEMBER, ORG, { name: 'x' })).code, 403);
    assert.equal((await orgs.updateOrganization(MANAGER, ORG, { name: 'Operations' })).name, 'Operations');
    const listed = (await orgs.listOrganizations(MANAGER))[0];
    assert.equal(listed.role, 'manager');
});

test('members use shared identities; only the owner and managers create, change, move and delete them', async () => {
    assert.equal((await identities.createIdentity(MEMBER, { name: 'root', username: 'root', type: 'password', password: 'x', organizationId: ORG })).code, 403);
    const shared = await identities.createIdentity(MANAGER, { name: 'root', username: 'root', type: 'password', password: 's3cret', organizationId: ORG });
    assert.ok(shared.id);

    assert.ok((await identities.listIdentities(MEMBER)).some(identity => identity.id === shared.id), 'members see it');
    assert.equal((await identities.getIdentity(MEMBER, shared.id)).id, shared.id, 'and may connect with it');
    assert.equal((await identities.updateIdentity(MEMBER, shared.id, { password: 'changed' })).code, 403);
    assert.equal((await identities.deleteIdentity(MEMBER, shared.id)).code, 403);
    assert.equal((await identities.getIdentityCredentials(shared.id)).password, 's3cret');

    const personal = await identities.createIdentity(MEMBER, { name: 'mine', username: 'me', type: 'password', password: 'x' });
    assert.equal((await identities.updateIdentity(MEMBER, personal.id, { name: 'still mine' })).success, true);
    assert.equal((await identities.moveIdentityToOrganization(MEMBER, personal.id, ORG)).code, 403);

    assert.equal((await identities.updateIdentity(OWNER, shared.id, { name: 'root (shared)' })).success, true);
    assert.equal((await identities.deleteIdentity(MANAGER, shared.id)).success, true);
});

test('pasting the password of a shared identity is for the owner and managers unless the organization allows members', async () => {
    const SessionManager = require('../server/lib/SessionManager');
    const { pasteIdentityPassword } = require('../server/controllers/serverSession');
    const shared = await identities.createIdentity(OWNER, { name: 'sudo', username: 'ops', type: 'password', password: 'shared-secret', organizationId: ORG });
    await Entry.create({ id: 900, name: 'host', type: 'server', organizationId: ORG, position: 0, config: { protocol: 'ssh', ip: '10.0.0.9', port: 22 } });
    const typed = [];
    const paste = async (accountId) => {
        const { sessionId } = SessionManager.create(accountId, 900, { identityId: shared.id });
        SessionManager.setConnection(sessionId, { stream: { write: data => typed.push(data), close() {}, destroy() {} } });
        const result = await pasteIdentityPassword(accountId, sessionId);
        await SessionManager.remove(sessionId);
        return result;
    };

    assert.equal((await paste(MEMBER)).code, 403);
    assert.deepEqual(typed, []);
    assert.equal((await paste(MANAGER)).message, 'Password pasted');
    await Organization.update({ auditSettings: { allowMemberPastePassword: true } }, { where: { id: ORG } });
    assert.equal((await paste(MEMBER)).message, 'Password pasted');
    assert.deepEqual(typed, ['shared-secret', 'shared-secret']);
    await Organization.update({ auditSettings: {} }, { where: { id: ORG } });
    await identities.deleteIdentity(OWNER, shared.id);
});

test('the owner transfers the ownership and becomes a manager', async () => {
    assert.equal((await orgs.transferOwnership(MANAGER, ORG, MEMBER)).code, 403);
    assert.equal((await orgs.transferOwnership(OWNER, ORG, 5)).code, 404, 'only active members can take over');
    await orgs.transferOwnership(OWNER, ORG, MEMBER);
    assert.deepEqual([await role(OWNER), await role(MEMBER)], ['manager', 'owner']);
    assert.equal((await orgs.leaveOrganization(MEMBER, ORG)).code, 403, 'the owner cannot leave');
});

test('a deleted owner hands over to a manager first; an organization without members is deleted with its content', async () => {
    assert.deepEqual(await orgs.handOverOrganizations(MEMBER), { transferred: [{ organizationId: ORG, newOwnerId: OWNER }], deleted: [] },
        'the manager wins over a member who joined earlier');

    await Organization.create({ id: 2, name: 'Solo' });
    await OrganizationMember.create({ organizationId: 2, accountId: 5, role: 'owner', status: 'active', invitedBy: 5 });
    await Snippet.create({ name: 'team', command: 'id', organizationId: 2 });
    await Identity.create({ name: 'shared', type: 'password', organizationId: 2 });
    await Folder.create({ name: 'Racks', organizationId: 2 });
    await Entry.create({ type: 'server', name: 'rack-1', organizationId: 2 });
    assert.deepEqual(await orgs.handOverOrganizations(5), { transferred: [], deleted: [2] });
    for (const Model of [Snippet, Identity, Folder, Entry, OrganizationMember]) assert.equal(await Model.count({ where: { organizationId: 2 } }), 0, Model.name);
    assert.equal(await Organization.findByPk(2), null);
});

test('deleting an organization removes its snippets and identities too', async () => {
    await Snippet.create({ name: 'ops', command: 'uptime', organizationId: ORG });
    await Identity.create({ name: 'ops key', type: 'ssh', organizationId: ORG });
    assert.equal((await orgs.deleteOrganization(MANAGER, ORG)).code, 403);
    assert.deepEqual(await orgs.deleteOrganization(OWNER, ORG), { success: true, name: 'Operations' });
    assert.equal(await Snippet.count({ where: { organizationId: ORG } }), 0);
    assert.equal(await Identity.count({ where: { organizationId: ORG } }), 0);
});
