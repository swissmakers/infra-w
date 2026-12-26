const { test } = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { WebSocket, WebSocketServer } = require('ws');
const { startHeartbeat } = require('../server/utils/wsHeartbeat');

test('WebSockets are pinged; a client that stops answering is disconnected', async () => {
    const wss = new WebSocketServer({ port: 0, host: '127.0.0.1' });
    await once(wss, 'listening');
    const timer = startHeartbeat(wss, 40);
    const url = `ws://127.0.0.1:${wss.address().port}`;

    const alive = new WebSocket(url);
    const silent = new WebSocket(url, { autoPong: false });
    let pings = 0;
    alive.on('ping', () => pings++);
    await Promise.all([once(alive, 'open'), once(silent, 'open')]);

    await once(silent, 'close');
    assert.ok(pings >= 2, 'the answering client was pinged');
    assert.equal(alive.readyState, WebSocket.OPEN);

    clearInterval(timer);
    alive.close();
    wss.close();
});
