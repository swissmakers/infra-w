// An idle WebSocket is closed by reverse proxies after their read timeout (60 s by default in nginx).
// The ping keeps it open and finds clients that are gone.
const startHeartbeat = (wss, interval = 30000) => {
    wss.on("connection", (socket) => socket.on("pong", () => { socket.isAlive = true; }));

    return setInterval(() => {
        for (const socket of wss.clients) {
            if (socket.isAlive === false) {
                socket.terminate();
                continue;
            }
            socket.isAlive = false;
            socket.ping();
        }
    }, interval).unref();
};

module.exports = { startHeartbeat };
