require('./support/isolate.cjs');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { getClientIp, getTrustProxyConfig } = require('../server/utils/requestIp');

const trustProxy = value => {
    process.env.TRUST_PROXY = value;
    return getTrustProxyConfig();
};

test('TRUST_PROXY takes a number of proxies, a list or a switch', () => {
    for (const [value, expected] of [['1', 1], ['2', 2], ['true', true], ['false', false], ['0', false], ['', false],
        ['10.0.0.1, 10.0.0.2', ['10.0.0.1', '10.0.0.2']], ['loopback', 'loopback']]) {
        assert.deepEqual(trustProxy(value), expected, `TRUST_PROXY=${value}`);
    }
});

test('a client behind one proxy cannot choose its address', async t => {
    const app = express();
    app.set('trust proxy', trustProxy('1'));
    app.get('/', (req, res) => res.send(getClientIp(req)));
    const server = app.listen(0, '127.0.0.1');
    t.after(() => new Promise(resolve => server.close(resolve)));
    await new Promise(resolve => server.once('listening', resolve));
    const addressFor = async forwarded => (await fetch(`http://127.0.0.1:${server.address().port}/`, { headers: { 'X-Forwarded-For': forwarded } })).text();
    // the proxy adds the address it sees behind the ones the client sent
    assert.equal(await addressFor('198.51.100.4'), '198.51.100.4');
    assert.equal(await addressFor('203.0.113.9, 198.51.100.4'), '198.51.100.4');
});
