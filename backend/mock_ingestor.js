const redis = require('redis');
const publisher = redis.createClient({ url: 'redis://localhost:6379' });

async function simulateMarket() {
    await publisher.connect();
    console.log("📈 Mock Ingestor Connected (12-Asset Market Active)");

    const assets = [
        { symbol: 'BTC-USD', price: 68400.00, volatility: 20 },
        { symbol: 'ETH-USD', price: 3500.00, volatility: 5 },
        { symbol: 'SOL-USD', price: 150.00, volatility: 0.5 },
        { symbol: 'BNB-USD', price: 600.00, volatility: 2 },
        { symbol: 'XRP-USD', price: 0.60, volatility: 0.005 },
        { symbol: 'ADA-USD', price: 0.70, volatility: 0.005 },
        { symbol: 'DOGE-USD', price: 0.15, volatility: 0.002 },
        { symbol: 'AVAX-USD', price: 45.00, volatility: 0.5 },
        { symbol: 'LINK-USD', price: 20.00, volatility: 0.2 },
        { symbol: 'DOT-USD', price: 10.00, volatility: 0.1 },
        { symbol: 'MATIC-USD', price: 1.00, volatility: 0.01 },
        { symbol: 'LTC-USD', price: 85.00, volatility: 0.5 }
    ];

    // Save initial prices to calculate a mock 24-hour change percentage
    const baselines = {};
    assets.forEach(a => baselines[a.symbol] = a.price);

    setInterval(async () => {
        const overviewData = [];

        for (let asset of assets) {
            const fluctuation = (Math.random() * (asset.volatility * 2)) - asset.volatility;
            asset.price += fluctuation;

            // Mock 24h change
            const change = ((asset.price - baselines[asset.symbol]) / baselines[asset.symbol]) * 100;
            overviewData.push({ id: asset.symbol, price: asset.price.toFixed(4), change: change.toFixed(2) });

            // 1. Publish Live Ticker Price
            const priceUpdate = { symbol: asset.symbol, price: asset.price.toFixed(4), timestamp: Date.now() };
            await publisher.publish('market-updates', JSON.stringify(priceUpdate));

            // 2. Generate Mock Order Book Data
            for (let i = 0; i < 5; i++) {
                const bidPrice = asset.price - (Math.random() * (asset.volatility * 1.5));
                const bidVolume = (Math.random() * 2).toFixed(4);
                await publisher.zAdd(`orderbook:${asset.symbol}:bids`, { score: bidPrice, value: JSON.stringify({ price: bidPrice.toFixed(4), vol: bidVolume, id: Date.now() + i }) });

                const askPrice = asset.price + (Math.random() * (asset.volatility * 1.5));
                const askVolume = (Math.random() * 2).toFixed(4);
                await publisher.zAdd(`orderbook:${asset.symbol}:asks`, { score: askPrice, value: JSON.stringify({ price: askPrice.toFixed(4), vol: askVolume, id: Date.now() + i }) });
            }

            await publisher.zRemRangeByRank(`orderbook:${asset.symbol}:bids`, 0, -51);
            await publisher.zRemRangeByRank(`orderbook:${asset.symbol}:asks`, 50, -1);
        }

        // 3. Publish the combined grid data for the home screen
        await publisher.publish('market-overview', JSON.stringify(overviewData));
    }, 1000); 
}

simulateMarket().catch(console.error);