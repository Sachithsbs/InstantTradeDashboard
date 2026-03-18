const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const redis = require('redis');

const app = express();
app.get('/', (req, res) => res.send('Trade Dashboard Backend is running!'));
const server = http.createServer(app);

const io = new Server(server, { cors: { origin: "*" } });

const redisClient = redis.createClient({ url: 'redis://localhost:6379' });
const subscriber = redisClient.duplicate(); 

(async () => {
    await redisClient.connect();
    await subscriber.connect();
    console.log("✅ Connected to Redis successfully");

    // NEW: Listen for the Home Grid data and broadcast to all users
    await subscriber.subscribe('market-overview', (message) => {
        io.emit('grid-update', JSON.parse(message));
    });

    await subscriber.subscribe('market-updates', async (message) => {
        const tickerData = JSON.parse(message);
        const symbol = tickerData.symbol; 
        
        const rawBids = await redisClient.zRangeWithScores(`orderbook:${symbol}:bids`, 0, 9, { REV: true });
        const rawAsks = await redisClient.zRangeWithScores(`orderbook:${symbol}:asks`, 0, 9);

        const bids = rawBids.map(b => JSON.parse(b.value));
        const asks = rawAsks.map(a => JSON.parse(a.value));

        io.to(symbol).emit('ticker-update', tickerData); 
        io.to(symbol).emit('orderbook-update', { bids, asks });
    });
})();

io.on('connection', (socket) => {
    console.log('User connected to Dashboard:', socket.id);
    
    socket.on('subscribe', (newSymbol) => {
        socket.rooms.forEach(room => { if (room !== socket.id) socket.leave(room); });
        socket.join(newSymbol);
    });
    socket.on('disconnect', () => console.log('User disconnected:', socket.id));
});

server.listen(4000, () => console.log('🚀 Backend streaming server active on http://localhost:4000'));