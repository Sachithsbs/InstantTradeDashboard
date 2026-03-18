const redis = require('redis');
const WebSocket = require('ws');

const publisher = redis.createClient({ url: 'redis://localhost:6379' });

// Map all 12 Binance symbols to your Dashboard symbols
const symbolMap = {
    'btcusdt': 'BTC-USD', 'ethusdt': 'ETH-USD', 'solusdt': 'SOL-USD',
    'bnbusdt': 'BNB-USD', 'xrpusdt': 'XRP-USD', 'adausdt': 'ADA-USD',
    'dogeusdt': 'DOGE-USD', 'avaxusdt': 'AVAX-USD', 'linkusdt': 'LINK-USD',
    'dotusdt': 'DOT-USD', 'maticusdt': 'MATIC-USD', 'ltcusdt': 'LTC-USD'
};

// We will hold the latest data here to blast to the Home Grid
const gridData = {};

async function startLiveMarket() {
    await publisher.connect();
    console.log("🟢 Connected to Redis");

    // Dynamically build the connection string for all 12 assets
    const streams = Object.keys(symbolMap).map(s => `${s}@ticker`).join('/');
    const ws = new WebSocket(`wss://stream.binance.com:9443/ws/${streams}`);

    ws.on('open', () => {
        console.log("🌐 Connected to Binance Live Market! Streaming 12 Assets in Real-Time...");
    });

    // 1. Listen for blazing-fast updates from the real market
    ws.on('message', async (data) => {
        const parsed = JSON.parse(data);

        // 'c' is current price, 's' is symbol, 'P' is 24h price change percent
        if (parsed.c && parsed.s && parsed.P) {
            const rawSymbol = parsed.s.toLowerCase();
            const dashboardSymbol = symbolMap[rawSymbol];
            if (!dashboardSymbol) return;

            const currentPrice = parseFloat(parsed.c);
            const priceChange = parseFloat(parsed.P);

            // Update our local memory for the Home Grid
            gridData[dashboardSymbol] = {
                id: dashboardSymbol,
                price: currentPrice.toFixed(4),
                change: priceChange.toFixed(2) // Real 24h change!
            };

            // Publish the Live Ticker Price for the Dashboard Chart
            const priceUpdate = { 
                symbol: dashboardSymbol, 
                price: currentPrice.toFixed(4), 
                timestamp: Date.now() 
            };
            await publisher.publish('market-updates', JSON.stringify(priceUpdate));

            // Generate Mock Order Book around the REAL price (to keep the UI populated)
            for (let i = 0; i < 5; i++) {
                const bidPrice = currentPrice - (Math.random() * (currentPrice * 0.0005));
                const bidVolume = (Math.random() * 2).toFixed(4);
                await publisher.zAdd(`orderbook:${dashboardSymbol}:bids`, { score: bidPrice, value: JSON.stringify({ price: bidPrice.toFixed(4), vol: bidVolume, id: Date.now() + i }) });

                const askPrice = currentPrice + (Math.random() * (currentPrice * 0.0005));
                const askVolume = (Math.random() * 2).toFixed(4);
                await publisher.zAdd(`orderbook:${dashboardSymbol}:asks`, { score: askPrice, value: JSON.stringify({ price: askPrice.toFixed(4), vol: askVolume, id: Date.now() + i }) });
            }

            // Keep Redis memory clean to avoid memory leaks
            await publisher.zRemRangeByRank(`orderbook:${dashboardSymbol}:bids`, 0, -51);
            await publisher.zRemRangeByRank(`orderbook:${dashboardSymbol}:asks`, 50, -1);
        }
    });

    // 2. Publish the combined grid data to Redis every 1 second
    setInterval(async () => {
        const overviewArray = Object.values(gridData);
        if (overviewArray.length > 0) {
            // This pushes to the 'market-overview' channel which your Home Grid is listening to
            await publisher.publish('market-overview', JSON.stringify(overviewArray));
        }
    }, 1000); 

    ws.on('error', (err) => console.error('WebSocket Error:', err));
}

startLiveMarket().catch(console.error);