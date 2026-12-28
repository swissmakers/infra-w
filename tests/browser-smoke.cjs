// Start the client on 127.0.0.1:4173 first, then run yarn test:ui
const assert = require('node:assert/strict');
const { mkdir, mkdtemp, rm, writeFile } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { join } = require('node:path');
const { baseURL, chromium, contextOptions, installFixtures, FIXTURE_NOW } = require('./support/ui-fixtures.cjs');
const { version } = require('../package.json');

const openPage = async (browser, errors, { fixedTime = false, signedIn = true } = {}) => {
    const context = await browser.newContext(contextOptions);
    context.setDefaultTimeout(10000);
    // the demo data has dates, such as the end of an API token
    if (fixedTime) await context.clock.setFixedTime(FIXTURE_NOW);
    const fixture = await installFixtures(context, { signedIn });
    const page = await context.newPage();
    page.on('pageerror', error => errors.push(error.message));
    return { fixture, page };
};
// a message may also close by itself in between
const closeToasts = async page => {
    while (await page.locator('.toast-close').count()) await page.locator('.toast-close').first().click({ timeout: 1000 }).catch(() => {});
};
const fitsWidth = page => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

const workspace = async (browser, errors) => {
    const { fixture, page } = await openPage(browser, errors);
    const preferencesSaved = () => page.waitForRequest(r => r.url().endsWith('/api/accounts/me/preferences') && r.method() === 'PATCH');
    await page.goto(baseURL + '/servers');
    await page.getByRole('heading', { name: 'Recent connections' }).waitFor();
    await page.locator('.host-row').first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('.server-list .server-object').count(), 8);
    await page.screenshot({ path: 'artifacts/v2/workspace-dark.png', fullPage: true });
    const search = page.getByRole('textbox', { name: 'Search servers…' });
    const visibleHosts = async query => {
        await search.fill(query);
        return page.locator('.server-list .server-object').allInnerTexts().then(names => names.map(name => name.trim()));
    };
    let previous = await visibleHosts('');
    for (const query of ['w', 'wi', 'win', 'win-', 'win-a', 'win-admin', 'win-admin-01']) {
        const current = await visibleHosts(query);
        assert.ok(current.every(name => previous.includes(name)), `"${query}" broadened the result`);
        previous = current;
    }
    assert.deepEqual(previous, ['win-admin-01']);
    assert.deepEqual(await visibleHosts('10.24.2.21'), ['core-db-01']);
    assert.equal((await visibleHosts('rdp')).length, 2);
    await visibleHosts('no-such-host');
    await page.getByText('Nothing matches the search.').waitFor();
    await search.fill('');
    await page.locator('.host-row').first().click();
    await page.getByText('Fixture connection unavailable').waitFor();
    assert.equal(fixture.requests.find(r => r.path === '/api/connections').body.identityId, 1);
    await page.locator('.toast-close').click();
    await page.locator('.toast').waitFor({ state: 'hidden' });
    const themeSaved = preferencesSaved();
    await page.getByRole('button', { name: 'Switch between light and dark' }).click();
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'light');
    assert.deepEqual((await themeSaved).postDataJSON(), { theme: { mode: 'light' } });
    await page.screenshot({ path: 'artifacts/v2/workspace-light.png', fullPage: true });
    await page.getByRole('button', { name: 'Show or hide the inventory' }).first().click();
    assert.match(await page.locator('.left-pane').getAttribute('class'), /collapsed/);
    await page.getByRole('button', { name: 'Show or hide the inventory' }).first().click();
    await page.getByRole('link', { name: 'Settings', exact: true }).click();
    await page.getByRole('heading', { name: 'Account', exact: true }).waitFor();
    await page.screenshot({ path: 'artifacts/v2/administration.png', fullPage: true });
    const logo = await page.locator('.brand-mark svg').boundingBox();
    assert.ok(logo.width >= 40 && Math.abs(logo.width - logo.height) < 1);
    assert.equal(await page.locator('.persistent-server-workspace .welcome-panel').count(), 1);
    await page.locator('.settings-navigation').getByRole('link', { name: 'Authentication', exact: true }).click();
    await page.getByRole('button', { name: 'Add LDAP', exact: true }).click();
    await page.getByRole('button', { name: 'Close dialog', exact: true }).focus();
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.querySelector('.dialog').contains(document.activeElement)), true);
    await page.keyboard.press('Tab');
    assert.equal(await page.getByRole('button', { name: 'Close dialog', exact: true }).evaluate(el => el === document.activeElement), true);
    await page.getByLabel('Domain', { exact: true }).fill('corp.example.com');
    await page.getByRole('button', { name: 'Fill in', exact: true }).click();
    assert.equal(await page.getByLabel('Server', { exact: true }).inputValue(), 'ipa.corp.example.com');
    assert.equal(await page.getByLabel('Port', { exact: true }).inputValue(), '636');
    const directory = page.getByLabel('Start with a template', { exact: true });
    await directory.focus();
    await page.keyboard.press('ArrowDown');
    await page.getByRole('option', { name: 'Microsoft Active Directory' }).waitFor();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    assert.equal(await directory.textContent(), 'Microsoft Active Directory');
    await page.getByRole('button', { name: 'Fill in', exact: true }).click();
    assert.equal(await page.getByLabel('Server', { exact: true }).inputValue(), 'dc01.corp.example.com');
    await page.getByLabel('Password of this account', { exact: true }).fill('fixture-only');
    await page.screenshot({ path: 'artifacts/v2/ldap-preset.png', fullPage: true });
    await page.getByRole('button', { name: 'Test connection', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.ldap-test-results'));
    assert.equal(fixture.requests.find(r => r.path === '/api/auth/providers/admin/ldap/test').body.host, 'dc01.corp.example.com');
    await page.keyboard.press('Escape');
    await page.getByRole('alertdialog').waitFor();
    await page.screenshot({ path: 'artifacts/v2/unsaved-dialog.png', fullPage: true });
    await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
    assert.equal(await page.locator('.dialog-area').count(), 1);
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Close without saving', exact: true }).click();
    await page.locator('.dialog-area').waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.getElementById('root').inert), false);
    await page.locator('.settings-navigation').getByRole('link', { name: 'Account', exact: true }).click();
    await page.getByRole('heading', { name: 'Account', exact: true }).waitFor();
    await page.screenshot({ path: 'artifacts/v2/account.png', fullPage: true });
    await page.locator('.settings-navigation').getByRole('link', { name: 'Terminal', exact: true }).click();
    await page.locator('.theme-cards').waitFor();
    await page.screenshot({ path: 'artifacts/v2/terminal.png', fullPage: true });
    fixture.connectionSucceeds = true;
    await page.locator('.workspace-global-nav').getByRole('link', { name: 'Workspace', exact: true }).click();
    await page.locator('.host-row').first().click();
    await page.locator('.xterm').waitFor();
    await page.locator('.xterm').evaluate(el => el.dataset.fixturePersistent = 'yes');
    const socketsBeforeNavigation = fixture.terminalSockets;
    assert.ok(socketsBeforeNavigation > 0);
    await page.locator('.workspace-global-nav').getByRole('link', { name: 'Settings', exact: true }).click();
    await page.locator('.settings-navigation').waitFor();
    await page.setViewportSize({ width: 1500, height: 950 });
    await page.locator('.workspace-global-nav').getByRole('link', { name: 'Workspace', exact: true }).click();
    await page.locator('.xterm').waitFor();
    assert.equal(await page.locator('.xterm').getAttribute('data-fixture-persistent'), 'yes');
    assert.equal(fixture.terminalSockets, socketsBeforeNavigation);
    assert.ok(!fixture.terminalMessages.some(message => message === '\x010,0'));
    await page.screenshot({ path: 'artifacts/v2/active-terminal.png', fullPage: true });
    await page.locator('.server-tab').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Share to watch', exact: true }).hover();
    const shared = page.waitForRequest(r => /\/api\/connections\/[^/]+\/share$/.test(r.url()) && r.method() === 'POST');
    await page.getByRole('menuitem', { name: 'For 8 hours', exact: true }).click();
    assert.deepEqual((await shared).postDataJSON(), { writable: false, hours: 8 });
    await page.getByText(/Anyone with the link can watch this session until/).waitFor();
    fixture.emit('CONNECTION_PROMPT', { id: 'prompt-1', title: 'edge-zrh-01', instructions: 'Duo two-factor login',
        prompts: [{ prompt: 'Verification code: ', echo: false }] });
    await page.getByRole('heading', { name: 'Sign in to edge-zrh-01' }).waitFor();
    await page.getByLabel('Verification code', { exact: true }).fill('123456');
    const answered = page.waitForRequest(r => r.url().endsWith('/api/connections/prompts/prompt-1'));
    await page.getByRole('button', { name: 'Continue', exact: true }).click();
    assert.deepEqual((await answered).postDataJSON(), { answers: ['123456'] });
    await page.getByRole('heading', { name: 'Sign in to edge-zrh-01' }).waitFor({ state: 'detached' });
    fixture.emit('CONNECTION_FAILED', { sessionId: 'x', serverName: 'core-db-01', message: 'The host key of 10.24.2.21:22 has changed' });
    await page.getByText('core-db-01: The host key of 10.24.2.21:22 has changed').waitFor();
    await page.locator('.server-tab').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'File manager', exact: true }).click();
    const fileManager = page.locator('[data-floating-windows] .file-manager-window');
    const fileItem = name => fileManager.locator('.file-item h2', { hasText: name });
    await fileItem('architecture.svg').waitFor();
    assert.equal(await page.evaluate(() => document.getElementById('root').inert), false, 'the workspace stays usable');
    // reduced motion still leaves a tiny transition
    const nextFrame = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const managerStart = await fileManager.boundingBox();
    await page.mouse.move(managerStart.x + 200, managerStart.y + 20);
    await page.mouse.down();
    await page.mouse.move(managerStart.x + 100, managerStart.y - 40, { steps: 4 });
    await page.mouse.up();
    await nextFrame();
    const managerMoved = await fileManager.boundingBox();
    assert.ok(managerMoved.x < managerStart.x && managerMoved.y < managerStart.y, 'file manager window is draggable');
    await page.mouse.click(managerMoved.x + managerMoved.width + 60, managerMoved.y + managerMoved.height + 40);
    await page.keyboard.press('Control+A');
    assert.equal(await fileManager.locator('.file-item.selected').count(), 0);
    await fileManager.locator('.address-bar').click();
    assert.equal(await fileManager.locator('.path-input').inputValue(), '/srv/www/');
    await fileManager.locator('.suggestion-item', { hasText: '/srv/www/releases' }).waitFor();
    await page.keyboard.type('.');
    await fileManager.locator('.suggestion-item', { hasText: '/srv/www/assets' }).waitFor({ state: 'detached' });
    assert.deepEqual(await fileManager.locator('.suggestion-item').allTextContents(), ['/srv/www/.well-known']);
    await page.keyboard.press('Escape');
    await fileManager.locator('.path-input').waitFor({ state: 'detached' });
    assert.equal(await fileManager.isVisible(), true);
    const typePath = async value => {
        await fileManager.locator('.address-bar').click();
        await fileManager.locator('.path-input').fill(value);
        await page.keyboard.press('Enter');
    };
    await typePath('/srv/www/missing.txt');
    await page.getByText('This file or folder does not exist.').waitFor();
    await typePath('/srv/www/nginx.conf');
    const typedEditor = page.locator('[data-floating-windows] .file-editor-window');
    await typedEditor.locator('.monaco-editor').waitFor();
    await typedEditor.getByRole('button', { name: 'Close', exact: true }).click();
    await typedEditor.waitFor({ state: 'detached' });
    const previews = page.locator('[data-floating-windows] .file-preview-window');
    const box = async locator => locator.boundingBox();
    const zIndex = locator => locator.evaluate(el => Number(el.style.zIndex));
    await fileItem('architecture.svg').click();
    // the diagram is 640 px wide
    const image = previews.first().locator('img');
    await page.waitForFunction(() => document.querySelector('.file-preview-window img')?.complete);
    await previews.first().getByRole('slider', { name: 'Zoom' }).fill('200');
    assert.equal(Math.round((await image.boundingBox()).width), 1280);
    const imageView = previews.first().locator('.preview-content');
    const scrollLeft = () => imageView.evaluate(el => Math.round(el.scrollLeft));
    const centered = await scrollLeft();
    assert.ok(centered > 0, 'zooming keeps the middle of the image in view');
    const viewBox = await imageView.boundingBox();
    await page.mouse.move(viewBox.x + viewBox.width / 2, viewBox.y + viewBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(viewBox.x + viewBox.width / 2 - 120, viewBox.y + viewBox.height / 2, { steps: 4 });
    await page.mouse.up();
    assert.equal(await scrollLeft(), centered + 120, 'a zoomed image is moved by dragging it');
    await previews.first().getByRole('button', { name: 'Fit to window', exact: true }).click();
    assert.ok((await image.boundingBox()).width <= 640);
    const firstStart = await box(previews.first());
    const header = await box(previews.first().locator('.floating-window-header'));
    await page.mouse.move(header.x + 100, header.y + 20);
    await page.mouse.down();
    await page.mouse.move(header.x + 700, header.y + 420, { steps: 5 });
    await page.mouse.up();
    await nextFrame();
    const firstMoved = await box(previews.first());
    assert.ok(firstMoved.x > firstStart.x && firstMoved.y > firstStart.y, 'preview window is draggable');
    await fileItem('topology.svg').click();
    await previews.nth(1).waitFor();
    const secondStart = await box(previews.nth(1));
    assert.deepEqual([secondStart.x - firstStart.x, secondStart.y - firstStart.y], [32, 32]);
    assert.ok(await zIndex(previews.nth(1)) > await zIndex(previews.first()));
    await page.mouse.click(firstMoved.x + firstMoved.width - 160, firstMoved.y + 20);
    assert.ok(await zIndex(previews.first()) > await zIndex(previews.nth(1)), 'clicking a window raises it');
    await previews.nth(1).getByRole('button', { name: 'Close', exact: true }).click();
    assert.equal(await previews.count(), 1);
    await fileItem('nginx.conf').click();
    const editor = page.locator('[data-floating-windows] .file-editor-window');
    await editor.locator('.monaco-editor').waitFor();
    await editor.locator('.view-lines').click();
    await page.keyboard.type('# reviewed');
    await editor.locator('.modified-indicator').waitFor();
    await page.keyboard.press('Control+A');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Escape');
    assert.equal(await fileManager.locator('.file-item.selected').count(), 0);
    assert.equal(await page.evaluate(() => Boolean(document.activeElement.closest('.file-editor-window'))), true);
    assert.equal(await fileManager.isVisible(), true);
    await page.screenshot({ path: 'artifacts/v2/file-windows.png' });
    await editor.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('button', { name: 'Close without saving', exact: true }).click();
    await editor.waitFor({ state: 'detached' });
    const listedFiles = async () => (await fileManager.locator('.file-item h2').allTextContents()).filter(name => /\.(svg|sh|conf)$/.test(name));
    assert.deepEqual(await listedFiles(), ['architecture.svg', 'deploy.sh', 'nginx.conf', 'topology.svg']);
    await fileManager.getByRole('button', { name: 'Sort by Size' }).click();
    assert.deepEqual(await listedFiles(), ['nginx.conf', 'architecture.svg', 'topology.svg', 'deploy.sh']);
    await fileManager.getByRole('button', { name: 'Size, sorted descending' }).click();
    assert.deepEqual(await listedFiles(), ['deploy.sh', 'topology.svg', 'architecture.svg', 'nginx.conf']);
    await fileManager.getByRole('button', { name: 'Sort by Name' }).click();
    assert.match(await fileManager.locator('.file-item .file-date').first().textContent(), /\d{1,2}:\d{2}/);
    await fileItem('nginx.conf').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Copy path', exact: true }).click();
    await page.getByText('Copied.').first().waitFor();
    const uploadSource = await mkdtemp(join(tmpdir(), 'infra-w-upload-'));
    await mkdir(join(uploadSource, 'site', 'assets'), { recursive: true });
    for (const name of ['index.html', 'assets/app.js', 'assets/app.css']) await writeFile(join(uploadSource, 'site', name), name);
    const uploadedPaths = () => fixture.requests.filter(r => r.path === '/api/entries/sftp/upload').map(r => r.query.path.replace(/^.*\/site\//, 'site/')).sort();
    const uploadFolder = async () => {
        await fileManager.getByRole('button', { name: 'Upload', exact: true }).click();
        const chooser = page.waitForEvent('filechooser');
        await page.getByRole('menuitem', { name: 'Upload folder' }).click();
        await (await chooser).setFiles(join(uploadSource, 'site'));
    };
    await uploadFolder();
    await page.getByText('3 items uploaded').waitFor();
    assert.deepEqual(uploadedPaths(), ['site/assets/app.css', 'site/assets/app.js', 'site/index.html']);
    assert.equal(await fileManager.locator('.upload-status-bar').count(), 0);
    fixture.refuseUpload = 'app.css';
    await uploadFolder();
    await page.getByText('2 uploaded, 1 not. site/assets/app.css: Your user may not do this on the server.').waitFor();
    fixture.refuseUpload = null;
    await rm(uploadSource, { recursive: true });
    await closeToasts(page);
    await fileManager.locator('.floating-window-header').getByRole('button', { name: 'Close', exact: true }).click();
    await fileManager.waitFor({ state: 'detached' });
    await page.locator('.workspace-global-nav').getByRole('link', { name: 'Settings', exact: true }).click();
    await page.locator('.settings-navigation').waitFor();
    assert.equal(await previews.first().isVisible(), false);
    await page.locator('.workspace-global-nav').getByRole('link', { name: 'Workspace', exact: true }).click();
    await previews.first().getByRole('button', { name: 'Close', exact: true }).click();
    await previews.first().waitFor({ state: 'detached' });
    await page.locator('.server-tab').first().click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'File manager', exact: true }).click();
    await fileItem('assets').click({ button: 'right' });
    const terminalHere = page.waitForRequest(r => r.url().endsWith('/api/connections') && r.method() === 'POST');
    await page.getByRole('menuitem', { name: 'Open terminal here', exact: true }).click();
    assert.equal((await terminalHere).postDataJSON().startPath, '/srv/www/assets');
    await fileManager.waitFor({ state: 'detached' });
    await page.locator('.xterm').first().waitFor();
};

const auditAndSettings = async (browser, errors) => {
    const { fixture, page } = await openPage(browser, errors, { fixedTime: true });
    await page.goto(baseURL + '/audit');
    await page.getByRole('button', { name: 'Open recording' }).first().click();
    await page.getByRole('button', { name: 'Play recording', exact: true }).click();
    await page.locator('.recording-display-area').getByText('systemctl status nginx', { exact: false }).waitFor();
    await page.getByRole('button', { name: 'Pause recording', exact: true }).click();
    await page.getByRole('button', { name: 'Play recording', exact: true }).waitFor();
    await page.screenshot({ path: 'artifacts/v2/recording-replay.png', fullPage: true });
    await page.keyboard.press('Escape');
    await page.locator('.recording-player-content').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Open recording' }).first().click();
    await page.getByRole('button', { name: 'Play recording', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.recording-player-content').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Open recording' }).nth(1).click();
    await page.getByRole('button', { name: 'Play recording', exact: true }).click();
    await page.getByRole('button', { name: 'Pause recording', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.recording-player-content').waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: 'Details', exact: true }).first().click();
    const expanded = page.locator('.row-expanded');
    assert.equal(await expanded.locator('h4', { hasText: 'Connection reason' }).locator('xpath=following-sibling::p').textContent(), 'CHG-4182 nginx upgrade');
    assert.equal(await expanded.getByText('connection reason:').count(), 0);
    const auditFilter = label => page.locator('.filter-group').filter({ has: page.getByText(label, { exact: true }) }).locator('.select-box__selected');
    const connectionLogs = page.waitForRequest(r => r.url().includes('/api/audit/logs?') && r.url().includes('category=connections'));
    await auditFilter('Activity').click();
    await page.locator('.select-box__option', { hasText: 'Server connections' }).click();
    await connectionLogs;
    await page.locator('.audit-row').nth(3).waitFor();
    assert.ok((await page.locator('.audit-row .cell.action').allTextContents()).every(action => action.endsWith('connection')));
    assert.equal(await page.locator('.audit-row .cell.action', { hasText: 'SSH connection' }).count(), 2);
    await auditFilter('Action').click();
    await page.locator('.select-box__option').first().waitFor();
    assert.deepEqual(await page.locator('.select-box__option').allTextContents(),
        ['All actions', 'SSH connection', 'SFTP connection', 'Proxmox connection', 'RDP connection', 'VNC connection',
            'Telnet connection', 'Session shared', 'Sharing stopped', 'Share permissions changed']);
    await page.keyboard.press('Escape');
    const download = page.waitForEvent('download');
    const exported = page.waitForRequest(r => r.url().includes('/api/audit/export?'));
    await page.getByRole('button', { name: 'Export CSV' }).click();
    const exportUrl = (await exported).url();
    assert.ok(exportUrl.includes('category=connections') && !exportUrl.includes('limit='), exportUrl);
    assert.equal((await exported).headers().authorization, 'Bearer fixture-token', 'the token is sent as a header, not in the URL');
    assert.match((await download).suggestedFilename(), /^infra-w-audit-\d{4}-\d{2}-\d{2}\.csv$/);
    await page.getByLabel('Keep entries').click();
    await page.getByRole('option', { name: '1 year', exact: true }).click();
    await page.getByRole('heading', { name: 'Keep entries for 1 year?' }).waitFor();
    const retentionSaved = page.waitForRequest(r => r.url().endsWith('/api/settings') && r.method() === 'PATCH');
    await page.getByRole('button', { name: 'Delete older entries', exact: true }).click();
    assert.deepEqual((await retentionSaved).postDataJSON(), { auditRetentionDays: 365 });
    await page.getByText('Audit entries are kept for: 1 year.').waitFor();
    fixture.user.role = 'user';
    await page.goto(baseURL + '/settings/authentication');
    await page.getByText('It does not exist, or only administrators can open it.').waitFor();
    assert.equal(await page.getByRole('button', { name: 'Add LDAP', exact: true }).count(), 0);
    const openOrganization = async () => {
        await page.goto(baseURL + '/settings/organizations');
        await page.locator('.org-toggle', { hasText: 'Operations' }).click();
        await page.locator('.org-detail').waitFor();
    };
    await openOrganization();
    assert.equal(await page.getByText('Audit settings', { exact: true }).count(), 0);
    fixture.user.role = 'admin';
    await openOrganization();
    await page.getByText('Audit settings', { exact: true }).click();
    await page.locator('.organization-audit-settings').waitFor();
    await page.getByRole('button', { name: 'More actions for Operations' }).click();
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByLabel('Name', { exact: true }).fill('Operations Zurich');
    const renamed = page.waitForRequest(r => r.url().endsWith('/api/organizations/1') && r.method() === 'PATCH');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.deepEqual((await renamed).postDataJSON(), { name: 'Operations Zurich', description: null });
    await page.getByRole('tab', { name: 'Members' }).click();
    const promoted = page.waitForRequest(r => r.url().endsWith('/api/organizations/1/members/2') && r.method() === 'PATCH');
    const memberMenu = page.getByRole('button', { name: 'More actions for Jana Keller' });
    await memberMenu.click();
    await page.getByRole('menuitem', { name: 'Make manager' }).click();
    assert.deepEqual((await promoted).postDataJSON(), { role: 'manager' });
    await page.locator('.org-detail').getByText('Manager', { exact: true }).waitFor();
    await memberMenu.click();
    await page.getByRole('menuitem', { name: 'Make member' }).waitFor();
    await page.getByRole('menuitem', { name: 'Transfer ownership' }).click();
    await page.getByRole('heading', { name: 'Make Jana Keller the owner?' }).waitFor();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.goto(baseURL + '/settings/integrations');
    await page.getByRole('button', { name: 'More actions for NetBox Zurich DC' }).click();
    await page.getByRole('menuitem', { name: 'Edit', exact: true }).click();
    await page.getByRole('tab', { name: 'Sync' }).click();
    await page.locator('.integration-sync-status').getByText('Imported 42 devices and 18 virtual machines').waitFor();
    await page.getByRole('button', { name: 'Preview', exact: true }).click();
    await page.getByText('1 new, 5 changed, 2 removed').waitFor();
    await page.screenshot({ path: 'artifacts/v2/netbox-dialog.png', fullPage: true });
    await page.getByRole('button', { name: 'Remove 2 servers' }).click();
    await page.getByText('They are no longer in NetBox.', { exact: false }).waitFor();
    await page.keyboard.press('Escape');
    await page.getByText('They are no longer in NetBox.', { exact: false }).waitFor({ state: 'detached' });
    await page.keyboard.press('Escape');
    await page.locator('.dialog').waitFor({ state: 'detached' });
    await page.goto(baseURL + '/snippets');
    await page.getByRole('searchbox', { name: 'Search name, description or code' }).fill('ss -t');
    await page.locator('.command-row').nth(1).waitFor({ state: 'detached' });
    assert.deepEqual(await page.locator('.command-row strong').allTextContents(), ['Listening ports']);
    await page.getByRole('tab', { name: 'Scripts' }).click();
    await page.getByRole('searchbox', { name: 'Search name, description or code' }).fill('');
    await page.getByRole('button', { name: 'Run Patch host on a server' }).click();
    assert.deepEqual(await page.locator('.command-picker__item h4').allTextContents(), ['edge-zrh-01', 'core-db-01', 'build-runner-04', 'backup-node-01']);
    const scriptRun = page.waitForRequest(r => r.url().endsWith('/api/connections') && r.method() === 'POST');
    await page.locator('.command-picker__item', { hasText: 'core-db-01' }).click();
    const runBody = (await scriptRun).postDataJSON();
    assert.deepEqual([runBody.entryId, runBody.identityId, runBody.scriptId], [2, 1, 1]);
    await page.getByRole('heading', { name: 'Recent connections' }).waitFor();
    await page.goto(baseURL + '/settings/authentication');
    await page.getByLabel('Sign out after a break of').fill('8');
    const settingsSaved = page.waitForRequest(r => r.url().endsWith('/api/settings') && r.method() === 'PATCH');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.deepEqual((await settingsSaved).postDataJSON(), { sessionIdleHours: 8, sessionMaxDays: 30 });
    await page.goto(baseURL + '/settings/hostKeys');
    const changedKey = page.locator('.settings-list-item').first();
    await changedKey.getByText('Key changed').waitFor();
    assert.match(await changedKey.textContent(), /10\.24\.2\.21:22.*core-db-01/);
    await changedKey.getByRole('button', { name: 'Accept new key' }).click();
    const accepted = page.waitForRequest(r => r.url().endsWith('/api/host-keys/2/accept'));
    await page.locator('.dialog').getByRole('button', { name: 'Accept new key' }).click();
    await accepted;
    await page.getByText('Key changed').waitFor({ state: 'detached' });
    await page.goto(baseURL + '/settings/apiTokens');
    await page.getByRole('button', { name: 'Create token' }).click();
    await page.getByLabel('Name', { exact: true }).fill('CI inventory');
    const createdToken = page.waitForRequest(r => r.url().endsWith('/api/tokens') && r.method() === 'PUT');
    await page.locator('.dialog').getByRole('button', { name: 'Create token' }).click();
    assert.deepEqual((await createdToken).postDataJSON(), { name: 'CI inventory', scope: 'read', days: 90 });
    await page.getByText('infw_Fx7q2mZfixtureOnlyTokenValueNotReal0123456789').waitFor();
    await page.getByRole('button', { name: 'Done', exact: true }).click();
    await page.locator('.settings-list-item', { hasText: 'CI inventory' }).getByText('Read only').waitFor();
    await page.goto(baseURL + '/settings/notifications');
    await page.getByLabel('Webhook URL').fill('https://ntfy.example.com/infra-w');
    await page.getByText('a scheduled backup fails', { exact: true }).click();
    const savedNotifications = page.waitForRequest(r => r.url().endsWith('/api/settings/notifications') && r.method() === 'PATCH');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.deepEqual((await savedNotifications).postDataJSON(), { webhookUrl: 'https://ntfy.example.com/infra-w', webhookEvents: ['backup.failed'] });
    await page.getByRole('button', { name: 'Send test' }).click();
    await page.getByText('The receiver accepted the test message.').waitFor();
    await page.goto(baseURL + '/settings/account');
    await page.getByRole('button', { name: 'Change password' }).click();
    await page.getByLabel('Current password').waitFor();
    await page.getByLabel('New password', { exact: true }).fill('short');
    await page.getByLabel('Repeat new password').fill('short');
    await page.locator('.dialog').getByRole('button', { name: 'Change password' }).click();
    await page.getByText('The new password must have at least 12 characters.').waitFor();
    await page.keyboard.press('Escape');
    await page.goto(baseURL + '/settings');
    const release = page.getByRole('link', { name: `INFRA-W ${version}` });
    assert.equal(await release.getAttribute('href'), `https://github.com/swissmakers/infra-w/releases/tag/v${version}`);
    await page.goto(baseURL + '/settings/users');
    const devices = page.locator('.settings-section', { has: page.getByRole('heading', { name: 'Signed-in devices' }) }).locator('.settings-list-item');
    await devices.nth(1).waitFor();
    assert.match(await devices.nth(1).textContent(), /Jana Keller · Chrome 129.0.0.0 on Windows 10/);
    await devices.filter({ hasText: 'Jana Keller' }).getByRole('button', { name: 'Sign out' }).click();
    await page.getByText('Device signed out.').waitFor();
    await devices.filter({ hasText: 'Jana Keller' }).waitFor({ state: 'detached' });
    assert.equal(await devices.count(), 1);
    await page.getByRole('button', { name: 'More actions for Jana Keller' }).click();
    assert.equal(await page.getByRole('menuitem', { name: 'Reset two-factor' }).count(), 1, 'j.keller has a passkey');
    await page.getByRole('menuitem', { name: 'Lock account' }).click();
    await page.getByRole('heading', { name: 'Lock Jana Keller?' }).waitFor();
    const locked = page.waitForRequest(r => r.url().endsWith('/api/users/2/lock'));
    await page.locator('.dialog').getByRole('button', { name: 'Lock account' }).click();
    assert.deepEqual((await locked).postDataJSON(), { locked: true });
    const kellerLocked = page.locator('.user-cell', { hasText: 'Jana Keller' }).getByText('Locked', { exact: true });
    await kellerLocked.waitFor();
    await page.screenshot({ path: 'artifacts/v2/users-admin.png', fullPage: true });
    await page.getByRole('button', { name: 'More actions for Jana Keller' }).click();
    assert.equal(await page.getByRole('menuitem', { name: 'Sign in as this user' }).count(), 0);
    await page.getByRole('menuitem', { name: 'Unlock account' }).click();
    await page.locator('.dialog').getByRole('button', { name: 'Unlock account' }).click();
    await kellerLocked.waitFor({ state: 'detached' });
    await page.getByRole('button', { name: 'More actions for Jana Keller' }).click();
    await page.getByRole('menuitem', { name: 'Sign in as this user' }).click();
    await page.getByRole('heading', { name: 'Sign in as Jana Keller?' }).waitFor();
    const theirConnections = page.waitForRequest(r => r.url().includes('/api/entries/recent') && r.headers().authorization === 'Bearer impersonation-token');
    await page.locator('.dialog').getByRole('button', { name: 'Sign in as this user' }).click();
    await page.getByText('You are working as Jana Keller, signed in by Alex Morgan.').waitFor();
    await theirConnections;
    const loggedOut = page.waitForRequest(r => r.url().endsWith('/api/auth/logout'));
    await page.getByRole('button', { name: 'Return to my account' }).click();
    assert.equal((await loggedOut).postDataJSON().token, 'impersonation-token');
    await page.locator('.impersonation-banner').waitFor({ state: 'detached' });
    await page.getByRole('heading', { name: 'Recent connections' }).waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('overrideToken')), null);
};

const phoneAndStates = async (browser, errors) => {
    const { fixture, page } = await openPage(browser, errors);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(baseURL + '/settings');
    await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
    await page.screenshot({ path: 'artifacts/v2/administration-mobile.png', fullPage: true });
    assert.equal(await fitsWidth(page), true);
    await page.goto(baseURL + '/servers');
    await page.getByRole('heading', { name: 'Recent connections' }).waitFor();
    await page.screenshot({ path: 'artifacts/v2/workspace-mobile.png', fullPage: true });
    assert.equal(await fitsWidth(page), true);
    await page.getByRole('button', { name: 'All servers' }).click();
    const drawerTop = await page.locator('.inventory-heading').boundingBox();
    const headerBox = await page.locator('.workspace-header').boundingBox();
    assert.ok(drawerTop.y >= headerBox.y + headerBox.height, 'the header does not cover the inventory');
    await page.locator('.server-list').getByRole('button', { name: 'Add server' }).click();
    await page.getByRole('heading', { name: 'Add server' }).waitFor();
    assert.equal(await fitsWidth(page), true);
    await page.keyboard.press('Escape');
    fixture.recentFails = true;
    await page.reload();
    await page.getByText('The recent connections could not be loaded.').waitFor();
    fixture.recentFails = false;
    await page.getByRole('button', { name: 'Try again', exact: true }).click();
    await page.getByText('The recent connections could not be loaded.').waitFor({ state: 'hidden' });
    fixture.inventory = [];
    await page.reload();
    await page.getByText('No servers yet', { exact: true }).waitFor();
    fixture.signedIn = false;
    await page.evaluate(() => localStorage.clear());
    await page.reload();
    await page.locator('.login-dialog').waitFor();
    assert.equal(await page.evaluate(() => document.documentElement.dataset.theme), 'light');
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
    await page.screenshot({ path: 'artifacts/v2/login-mobile.png', fullPage: true });
};

const passkeysAndVault = async (browser, errors) => {
    // WebAuthn needs a host name, an IP address is not a valid relying party
    const passkeyContext = await browser.newContext(contextOptions);
    const passkeyFixture = await installFixtures(passkeyContext);
    const passkeyPage = await passkeyContext.newPage();
    passkeyPage.on('pageerror', error => errors.push(error.message));
    const authenticator = await passkeyContext.newCDPSession(passkeyPage);
    await authenticator.send('WebAuthn.enable');
    const { authenticatorId } = await authenticator.send('WebAuthn.addVirtualAuthenticator', { options: { protocol: 'ctap2', transport: 'internal',
        hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true, hasPrf: true } });
    const passkeyURL = baseURL.replace('127.0.0.1', 'localhost');
    const signOut = async () => {
        passkeyFixture.signedIn = false;
        await passkeyPage.evaluate(() => localStorage.clear());
        await passkeyPage.reload();
    };
    await passkeyPage.goto(passkeyURL + '/settings/account');
    await passkeyPage.getByRole('heading', { name: 'Sign in with your fingerprint next time?' }).waitFor();
    await passkeyPage.screenshot({ path: 'artifacts/v2/passkey-prompt.png', fullPage: true });
    const promptDismissed = passkeyPage.waitForRequest(r => r.url().endsWith('/api/accounts/me/preferences') && r.method() === 'PATCH');
    await passkeyPage.getByRole('button', { name: 'Set up passkey' }).click();
    await passkeyPage.getByText('Passkey added. You can use it at the next sign-in.').waitFor();
    assert.deepEqual((await promptDismissed).postDataJSON(), { general: { passkeyPromptDismissed: true } });
    assert.deepEqual(Object.keys(passkeyFixture.requests.find(r => r.path === '/api/accounts/passkeys/register/verify').body).sort(), ['name', 'response']);
    await passkeyPage.reload();
    await passkeyPage.getByText('My passkey').waitFor();
    await passkeyPage.getByRole('button', { name: 'Add passkey' }).click();
    await passkeyPage.locator('.dialog').getByRole('button', { name: 'Add passkey' }).click();
    await passkeyPage.getByText('This device already has a passkey for your account.').waitFor();
    await passkeyPage.locator('.toast-close').click();
    await passkeyPage.goto(passkeyURL + '/settings/vault');
    await passkeyPage.getByRole('button', { name: 'Set up vault' }).click();
    await passkeyPage.getByLabel('New recovery passphrase').fill('correct horse battery');
    await passkeyPage.getByLabel('Repeat passphrase').fill('correct horse battery');
    await passkeyPage.locator('.dialog').getByRole('button', { name: 'Set up vault' }).click();
    await passkeyPage.getByText('The vault is set up and unlocked.').waitFor();
    assert.deepEqual(Object.keys(passkeyFixture.requests.find(r => r.path === '/api/vault' && r.method === 'POST').body).sort(), ['iterations', 'kek', 'salt'],
        'the passphrase itself is never sent');
    await passkeyPage.getByText('Only for signing in').waitFor();
    await passkeyPage.getByRole('button', { name: 'Use to unlock' }).click();
    await passkeyPage.getByText('This passkey now unlocks the vault.').waitFor();
    await passkeyPage.screenshot({ path: 'artifacts/v2/vault.png', fullPage: true });
    await passkeyPage.getByLabel('Passbolt server').fill('https://passbolt.example.com');
    await passkeyPage.getByRole('button', { name: 'Save', exact: true }).click();
    await passkeyPage.getByText('Server key 6B1F3F2E', { exact: false }).waitFor();
    await passkeyPage.getByRole('button', { name: 'Link account' }).click();
    const passboltKey = join(await mkdtemp(join(tmpdir(), 'infra-w-passbolt-')), 'private.asc');
    await writeFile(passboltKey, '-----BEGIN PGP PRIVATE KEY BLOCK-----\nfixture\n-----END PGP PRIVATE KEY BLOCK-----\n');
    await passkeyPage.getByLabel('Passbolt user ID or the address of your user page').fill('https://passbolt.example.com/app/users/view/0d3f6a0e-3b7c-4c5e-9a53-2b1f0c9d8e7a');
    await passkeyPage.getByLabel('Private key file').setInputFiles(passboltKey);
    await passkeyPage.locator('.dialog').getByRole('button', { name: 'Link account' }).click();
    await passkeyPage.getByText('Linked as Passbolt user 0d3f6a0e-3b7c-4c5e-9a53-2b1f0c9d8e7a').waitFor();
    assert.match(passkeyFixture.requests.find(r => r.path === '/api/vault/passbolt').body.privateKey, /^-----BEGIN PGP PRIVATE KEY BLOCK-----/);
    await rm(passboltKey);
    await closeToasts(passkeyPage);
    await passkeyPage.goto(passkeyURL + '/settings/identities');
    await passkeyPage.getByRole('button', { name: 'Add identity' }).first().click();
    await passkeyPage.getByLabel('Name', { exact: true }).fill('root via Passbolt');
    await passkeyPage.getByLabel('Username').fill('root');
    await passkeyPage.getByLabel('Sign in with').click();
    await passkeyPage.getByText('Password from Passbolt').click();
    await passkeyPage.getByLabel('Entry in Passbolt').fill('7a1c3e5f-2b4d-4f6a-8c9e-0b1d2f3a4c5e');
    await passkeyPage.locator('.dialog').getByRole('button', { name: 'Add identity' }).click();
    await passkeyPage.getByText('Identity added.').waitFor();
    assert.deepEqual(passkeyFixture.requests.find(r => r.path === '/api/identities' && r.method === 'PUT').body,
        { name: 'root via Passbolt', username: 'root', sourceRef: '7a1c3e5f-2b4d-4f6a-8c9e-0b1d2f3a4c5e', type: 'password', source: 'passbolt' });
    await passkeyPage.locator('.toast-close').click();
    await passkeyPage.goto(passkeyURL + '/settings/vault');
    await passkeyPage.getByText('Unlocks the vault', { exact: true }).waitFor();
    const vaultKey = passkeyFixture.passkeys[0].vaultKey;
    const lastUnlock = () => passkeyFixture.requests.filter(r => r.path === '/api/vault/unlock').at(-1).body;
    await passkeyPage.getByRole('button', { name: 'Lock vault' }).click();
    await passkeyPage.getByText('Locked', { exact: true }).waitFor();
    await passkeyPage.getByRole('button', { name: 'Unlock vault' }).click();
    await passkeyPage.getByLabel('Recovery passphrase').fill('not the passphrase');
    await passkeyPage.locator('.dialog').getByRole('button', { name: 'Unlock', exact: true }).click();
    await passkeyPage.getByText('The passphrase is wrong.').waitFor();
    await passkeyPage.getByRole('button', { name: 'Unlock with passkey' }).click();
    await passkeyPage.getByText('Unlocked', { exact: true }).waitFor();
    assert.equal(lastUnlock().kek, vaultKey, 'the passkey gives the same vault key every time');
    passkeyFixture.vault.unlocked = false;
    passkeyFixture.emit('VAULT_UNLOCK_REQUIRED', {});
    await passkeyPage.getByRole('heading', { name: 'Unlock your vault' }).waitFor();
    const refused = passkeyPage.waitForRequest(r => r.url().endsWith('/api/vault/unlock'));
    await passkeyPage.keyboard.press('Escape');
    assert.deepEqual((await refused).postDataJSON(), { cancel: true });
    await closeToasts(passkeyPage);
    await signOut();
    await passkeyPage.getByRole('button', { name: 'Sign in with passkey' }).click();
    await passkeyPage.locator('.login-dialog').waitFor({ state: 'hidden' });
    assert.equal(passkeyFixture.signedIn, true);
    await passkeyPage.getByText('Unlocked', { exact: true }).waitFor();
    assert.deepEqual(lastUnlock(), { credentialId: passkeyFixture.passkeys[0].credentialId, kek: vaultKey }, 'signing in with the passkey unlocks the vault too');
    assert.deepEqual(passkeyFixture.requests.filter(r => r.path === '/api/auth/passkey/verify').at(-1).body.response.clientExtensionResults, {},
        'the secret of the passkey stays in the browser');
    await passkeyPage.goto(passkeyURL + '/servers');
    await signOut();
    await passkeyPage.getByRole('button', { name: 'Sign in with passkey' }).click();
    await passkeyPage.locator('.host-row', { hasText: 'edge-zrh-01' }).waitFor();
    assert.equal(await passkeyPage.getByText('The recent connections could not be loaded.').count(), 0);
    passkeyFixture.passkeys = [];
    await signOut();
    await passkeyPage.getByRole('button', { name: 'Sign in with passkey' }).click();
    await passkeyPage.getByText('This passkey is no longer registered in INFRA-W.', { exact: false }).waitFor();
    for (let attempt = 0; (await authenticator.send('WebAuthn.getCredentials', { authenticatorId })).credentials.length; attempt++) {
        assert.ok(attempt < 20, 'the device keeps offering a passkey the server does not know');
        await passkeyPage.waitForTimeout(100);
    }
    await passkeyPage.locator('.toast-close').click();
    await passkeyPage.getByRole('button', { name: 'Sign in with passkey' }).click();
    await passkeyPage.getByText('No passkey was used.', { exact: false }).waitFor();
};

const dialogsAndErrors = async (browser, errors) => {
    const { fixture, page } = await openPage(browser, errors);
    const dialog = page.locator('.dialog');
    const request = (path, method) => page.waitForRequest(r => new URL(r.url()).pathname === path && r.method() === method);
    await page.goto(baseURL + '/servers');
    const addServer = () => page.locator('.server-list').getByRole('button', { name: 'Add server' }).click();
    await addServer();
    await page.getByLabel('Name', { exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await addServer();
    await dialog.getByRole('button', { name: 'Add server' }).click();
    await page.getByText('Enter a name.').waitFor();
    await dialog.getByText('RDP', { exact: true }).click();
    assert.equal(await page.getByLabel('Port', { exact: true }).inputValue(), '3389');
    await page.getByLabel('Name', { exact: true }).fill('win-new-01');
    await page.getByLabel('Address', { exact: true }).fill('10.24.3.50');
    const added = request('/api/entries', 'PUT');
    await page.keyboard.press('Enter');
    const { name, type, config } = (await added).postDataJSON();
    assert.deepEqual([name, type, config.protocol, config.ip, config.port], ['win-new-01', 'server', 'rdp', '10.24.3.50', '3389']);
    await dialog.waitFor({ state: 'detached' });

    await page.locator('.server-list').getByText('core-db-01').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Delete', exact: true }).click();
    await page.getByRole('heading', { name: 'Delete core-db-01?' }).waitFor();
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(fixture.requests.some(r => r.method === 'DELETE'), false);

    await page.locator('.server-list').getByText('core-db-01').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Tags' }).click();
    await page.getByRole('button', { name: 'Edit production' }).click();
    await page.getByRole('button', { name: 'Delete tag' }).click();
    await page.getByRole('heading', { name: 'Delete production?' }).waitFor();
    const tagDeleted = request('/api/tags/1', 'DELETE');
    await dialog.getByRole('button', { name: 'Delete tag' }).click();
    await tagDeleted;

    await page.goto(baseURL + '/settings/authentication');
    await page.locator('.settings-list-item', { hasText: 'FreeIPA' }).locator('.toggle-switch').click();
    await page.getByText('This turns off: Username and password.', { exact: false }).waitFor();
    const switched = request('/api/auth/providers/admin/ldap/3', 'PATCH');
    await dialog.getByRole('button', { name: 'Turn on' }).click();
    assert.deepEqual((await switched).postDataJSON(), { enabled: true });

    // a page that could not load says so and loads again
    for (const [path, api, message, loaded] of [
        ['users', '/api/users/list', 'The users could not be loaded.', 'Jana Keller'],
        ['integrations', '/api/integrations/list', 'The integrations could not be loaded.', 'NetBox Zurich DC'],
        ['hostKeys', '/api/host-keys', 'The host keys could not be loaded.', '10.24.2.21:22'],
        ['monitoring', '/api/status-checker/settings/global', 'These settings could not be loaded.', 'Check servers'],
        ['backup', '/api/backup/settings', 'The backup settings could not be loaded.', 'NAS Zurich'],
    ]) {
        fixture.failing.add(api);
        await page.goto(`${baseURL}/settings/${path}`);
        await page.getByText(message).waitFor();
        fixture.failing.clear();
        await page.getByRole('button', { name: 'Try again' }).click();
        await page.getByText(loaded, { exact: false }).first().waitFor();
        await page.getByText(message).waitFor({ state: 'detached' });
    }

    await page.goto(baseURL + '/settings/monitoring');
    const interval = page.getByLabel('Every', { exact: true });
    await interval.fill('');
    await interval.pressSequentially('120');
    const intervalSaved = request('/api/status-checker/settings/global', 'PATCH');
    await page.getByRole('button', { name: 'Save', exact: true }).click();
    assert.equal((await intervalSaved).postDataJSON().statusInterval, 120);

    await page.goto(baseURL + '/settings/backup');
    await page.getByLabel('How often').click();
    await page.getByRole('option', { name: 'Weekly' }).click();
    await page.getByRole('button', { name: 'Discard' }).click();
    assert.equal(await page.getByLabel('How often').textContent(), 'Daily');
    await page.getByRole('button', { name: 'Save', exact: true }).waitFor({ state: 'detached' });

    fixture.user.totpEnabled = true;
    await page.goto(baseURL + '/settings/account');
    await page.getByRole('button', { name: 'Turn off two-factor authentication' }).click();
    await page.getByRole('heading', { name: 'Turn off two-factor authentication?' }).waitFor();
    assert.equal(fixture.requests.some(r => r.path === '/api/accounts/totp/disable'), false);
    const turnedOff = request('/api/accounts/totp/disable', 'POST');
    await dialog.getByRole('button', { name: 'Turn off' }).click();
    await turnedOff;

    await page.goto(baseURL + '/settings/keymaps');
    await page.getByRole('button', { name: 'Reset all' }).click();
    await page.getByRole('heading', { name: 'Reset all shortcuts?' }).waitFor();
    assert.equal(fixture.requests.some(r => r.path === '/api/keymaps/reset'), false);
    await page.keyboard.press('Escape');
};

// the server answers in English, the interface shows its answers in the language of the user
const serverMessages = async (browser, errors) => {
    const { fixture, page } = await openPage(browser, errors);
    fixture.user.preferences.general.language = 'de';
    fixture.connectionSucceeds = true;
    await page.routeWebSocket(/\/api\/ws\/term/, () => {});
    await page.goto(baseURL + '/servers');
    await page.locator('.host-row', { hasText: 'edge-zrh-01' }).click();
    await page.getByText('Verbindung zu edge-zrh-01 wird aufgebaut').waitFor();
    fixture.emit('CONNECTION_FAILED', { sessionId: 'other', serverName: 'core-db-01', message: 'connect ECONNREFUSED 10.24.2.21:22' });
    await page.getByText('core-db-01: Der Server hat die Verbindung abgelehnt. Prüfe die Adresse und den Port.').waitFor();

    await page.route('**/api/users', route => route.request().method() === 'PUT'
        ? route.fulfill({ status: 409, contentType: 'application/json', body: JSON.stringify({ code: 409, message: 'This account already exists' }) }) : route.fallback());
    await page.goto(baseURL + '/settings/users');
    await page.getByRole('button', { name: 'Benutzer hinzufügen' }).click();
    const dialog = page.locator('.dialog');
    for (const [label, value] of [['Vorname', 'Jana'], ['Nachname', 'Keller'], ['Benutzername', 'j.keller'], ['Passwort', 'correct horse battery']]) {
        await dialog.getByLabel(label, { exact: true }).fill(value);
    }
    await dialog.getByRole('button', { name: 'Benutzer hinzufügen' }).click();
    await dialog.getByText('Dieser Benutzername ist schon vergeben.').waitFor();
};

// a page behind the sign-in dialog must not ask for data and keep the refusal
const signIn = (browser, errors) => Promise.all([
    { path: '/servers', loaded: 'edge-zrh-01' },
    { path: '/servers', loaded: 'edge-zrh-01', expired: true },
    { path: '/settings/users', loaded: 'Jana Keller' },
    { path: '/audit', loaded: 'j.keller' },
].map(async ({ path, loaded, expired = false }) => {
    const { fixture, page } = await openPage(browser, errors, { signedIn: expired });
    fixture.signedIn = false;
    await page.goto(baseURL + path);
    await page.getByLabel('Username').fill('a.morgan');
    await page.getByLabel('Password', { exact: true }).fill('correct horse battery');
    await page.waitForLoadState('networkidle');
    const early = fixture.requests.map(r => r.path).filter(api => !/^\/api\/(auth|service)\//.test(api));
    assert.deepEqual([...new Set(early)], expired ? ['/api/accounts/me'] : [], path);
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await page.locator('.main-content').getByText(loaded, { exact: false }).first().waitFor();
}));

// a window of its own closes with its session, but not when only the network fails
const popout = async (browser, errors) => {
    const { fixture, page } = await openPage(browser, errors);
    fixture.connectionSucceeds = true;
    const context = page.context();
    await context.addInitScript(() => {
        const Native = window.WebSocket;
        window.WebSocket = class extends Native {
            constructor(url) { super(url); if (String(url).includes('/ws/term')) window.terminalSocket = this; }
        };
    });
    let gone = false;
    await context.route(/\/api\/connections\/[^/]+$/, route => route.request().method() !== 'GET' ? route.fallback()
        : route.fulfill({ status: gone ? 404 : 200, contentType: 'application/json', body: JSON.stringify(gone ? { code: 404, message: 'Session not found' }
            : { id: 'popout', server: { id: 1, name: 'edge-zrh-01', renderer: 'terminal', protocol: 'ssh' } }) }));
    await page.goto(baseURL + '/servers');
    await page.locator('.host-row', { hasText: 'edge-zrh-01' }).click();
    const openWindow = async () => {
        await page.locator('.xterm').getByText('node-exporter').waitFor();
        await page.locator('.server-tab').first().click({ button: 'right' });
        const opened = context.waitForEvent('page');
        await page.getByRole('menuitem', { name: 'Open in a window' }).click();
        const popup = await opened;
        await popup.locator('.xterm').getByText('node-exporter').waitFor();
        return popup;
    };
    const drop = (popup, wasClean) => popup.evaluate(clean => { window.terminalSocket.onclose(new CloseEvent('close', { code: clean ? 1000 : 1006, wasClean: clean })); }, wasClean);

    const popup = await openWindow();
    const notice = popup.getByText('Connection lost, reconnecting…');
    const before = fixture.terminalSockets;
    await drop(popup, false);
    await notice.waitFor();
    await notice.waitFor({ state: 'detached' });
    await popup.locator('.xterm').getByText('node-exporter').waitFor();
    assert.equal(fixture.terminalSockets, before + 1, 'the window connected again');

    gone = true;
    await drop(popup, false);
    await popup.getByText('This session is no longer open.', { exact: false }).waitFor();
    const closedByUser = popup.waitForEvent('close');
    await popup.getByRole('button', { name: 'Close' }).click();
    await closedByUser;

    gone = false;
    const second = await openWindow();
    const closedWithSession = second.waitForEvent('close');
    await drop(second, true).catch(() => {});
    await closedWithSession;
};

const SETTINGS_PAGES = ['account', 'sessions', 'identities', 'vault', 'apiTokens', 'preferences', 'terminal', 'fileManager', 'keymaps', 'users', 'organizations',
    'authentication', 'integrations', 'monitoring', 'notifications', 'hostKeys', 'backup'];

const textsInEveryLanguage = (browser, errors) => Promise.all(['en', 'de', 'fr', 'it', 'es'].map(async language => {
    const { fixture, page } = await openPage(browser, errors);
    fixture.user.preferences.general.language = language;
    await page.goto(baseURL + '/servers');
    for (const path of ['/servers', '/snippets', '/audit', ...SETTINGS_PAGES.map(section => `/settings/${section}`)]) {
        // the way the browser goes back and forth, without loading the client again
        await page.evaluate(next => { history.pushState(null, '', next); dispatchEvent(new PopStateEvent('popstate')); }, path);
        await page.locator('h1:visible').waitFor();
        await page.waitForTimeout(200);
        // a missing text shows its key
        const keys = await page.evaluate(() => document.body.innerText.match(/\b(common|audit|snippets|scripts|share|workspace|settings|servers)(\.\w[\w-]*)+/g));
        assert.equal(keys, null, `${language} ${path}`);
        assert.equal(await fitsWidth(page), true, `${language} ${path}`);
    }
}));

// one part alone: yarn test:ui dialogsAndErrors
const only = process.argv[2];

(async () => {
    await mkdir('artifacts/v2', { recursive: true });
    const browser = await chromium.launch({ headless: true });
    const errors = [];
    try {
        // every part has a browser context of its own, so they run side by side
        await Promise.all([workspace, auditAndSettings, phoneAndStates, passkeysAndVault, dialogsAndErrors, serverMessages, signIn, popout, textsInEveryLanguage].filter(part => !only || part.name === only).map(async part => {
            const start = Date.now();
            const seconds = () => Math.round((Date.now() - start) / 1000);
            // the other parts go on, closing the browser under them would hide this error
            await part(browser, errors).then(() => console.log(`${part.name} passed in ${seconds()} s`), error => {
                console.error(`${part.name} failed after ${seconds()} s`, error);
                process.exitCode = 1;
            });
        }));
        assert.deepEqual(errors, []);
    } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
