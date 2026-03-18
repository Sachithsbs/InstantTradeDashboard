"use client";

import { useEffect, useState, useRef } from "react";
import { io, Socket } from "socket.io-client";
import dynamic from "next/dynamic";

const ReactApexChart = dynamic(() => import("react-apexcharts"), { ssr: false });

const WATCHLIST = [
  { id: "BTC-USD", binance: "BTCUSDT", name: "Bitcoin" }, { id: "ETH-USD", binance: "ETHUSDT", name: "Ethereum" },
  { id: "SOL-USD", binance: "SOLUSDT", name: "Solana" }, { id: "BNB-USD", binance: "BNBUSDT", name: "Binance Coin" },
  { id: "XRP-USD", binance: "XRPUSDT", name: "Ripple" }, { id: "ADA-USD", binance: "ADAUSDT", name: "Cardano" },
  { id: "DOGE-USD", binance: "DOGEUSDT", name: "Dogecoin" }, { id: "AVAX-USD", binance: "AVAXUSDT", name: "Avalanche" },
  { id: "LINK-USD", binance: "LINKUSDT", name: "Chainlink" }, { id: "DOT-USD", binance: "DOTUSDT", name: "Polkadot" },
  { id: "MATIC-USD", binance: "MATICUSDT", name: "Polygon" }, { id: "LTC-USD", binance: "LTCUSDT", name: "Litecoin" }
];

const TIMEFRAMES = [{ label: "1m", value: "1m" }, { label: "15m", value: "15m" }, { label: "1H", value: "1h" }, { label: "1D", value: "1d" }];

// --- MAIN APP ROUTER ---
export default function App() {
  const [currentView, setCurrentView] = useState<"home" | "dashboard">("home");
  const [activeSymbol, setActiveSymbol] = useState("BTC-USD");

  if (currentView === "home") {
    return <HomeGrid onSelect={(symbol) => { setActiveSymbol(symbol); setCurrentView("dashboard"); }} />;
  }
  return <DashboardView activeSymbol={activeSymbol} setActiveSymbol={setActiveSymbol} onBack={() => setCurrentView("home")} />;
}

// --- SCREEN 1: THE HOME GRID (NOW POWERED BY WEBSOCKETS) ---
function HomeGrid({ onSelect }: { onSelect: (sym: string) => void }) {
  const [markets, setMarkets] = useState<any[]>(WATCHLIST.map(w => ({ ...w, price: 0, change: 0 })));

  useEffect(() => {
    const socket = io("http://localhost:4000");

    socket.on("grid-update", (data: any[]) => {
      setMarkets(prev => prev.map(coin => {
        const update = data.find(d => d.id === coin.id);
        if (update) return { ...coin, price: parseFloat(update.price), change: parseFloat(update.change) };
        return coin;
      }));
    });

    return () => { socket.disconnect(); };
  }, []);

  return (
    <main className="min-h-screen bg-gray-950 text-white p-10 font-sans">
      <div className="max-w-7xl mx-auto">
        <h1 className="text-5xl font-bold mb-2 text-blue-400">Market Overview</h1>
        <p className="text-gray-400 mb-10">Select an asset to open the live trading dashboard.</p>
        
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
          {markets.map((coin) => (
            <div key={coin.id} onClick={() => onSelect(coin.id)} className="bg-gray-900 border border-gray-800 p-6 rounded-xl shadow-lg hover:border-blue-500 hover:shadow-blue-500/20 cursor-pointer transition-all duration-200">
              <div className="flex justify-between items-center mb-4">
                <h2 className="text-xl font-bold">{coin.name}</h2>
                <span className="text-xs font-mono bg-gray-800 text-gray-400 px-2 py-1 rounded">{coin.id}</span>
              </div>
              <p className="text-3xl font-mono font-bold mb-2">${coin.price ? coin.price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 }) : "..."}</p>
              <p className={`text-sm font-bold ${coin.change >= 0 ? "text-green-500" : "text-red-500"}`}>
                {coin.change > 0 ? "+" : ""}{coin.change.toFixed(2)}% (Live)
              </p>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

// --- SCREEN 2: THE DETAILED DASHBOARD ---
function DashboardView({ activeSymbol, setActiveSymbol, onBack }: { activeSymbol: string, setActiveSymbol: any, onBack: () => void }) {
  const [timeframe, setTimeframe] = useState("1m");
  const [ticker, setTicker] = useState({ symbol: "Loading...", price: "0.00" });
  const [orderBook, setOrderBook] = useState({ bids: [] as any[], asks: [] as any[] });
  const [priceDirection, setPriceDirection] = useState<"up" | "down" | "neutral">("neutral");
  const [ohlcData, setOhlcData] = useState<{x: number, y: number[]}[]>([]);
  const [alertPrice, setAlertPrice] = useState("");
  const [isAlertActive, setIsAlertActive] = useState(false);

  const alertPriceRef = useRef("");
  const isAlertActiveRef = useRef(false);
  const socketRef = useRef<Socket | null>(null);

  useEffect(() => { alertPriceRef.current = alertPrice; }, [alertPrice]);
  useEffect(() => { isAlertActiveRef.current = isAlertActive; }, [isAlertActive]);

  useEffect(() => {
    if (!socketRef.current) socketRef.current = io("http://localhost:4000");
    const socket = socketRef.current;

    socket.emit("subscribe", activeSymbol);
    setOhlcData([]);
    setTicker({ symbol: activeSymbol, price: "0.00" });
    setIsAlertActive(false);
    isAlertActiveRef.current = false;

    // Load static background history for visual context
    const fetchHistory = async () => {
      try {
        const binanceSymbol = activeSymbol.replace('-', '');
        const res = await fetch(`https://api.binance.com/api/v3/klines?symbol=${binanceSymbol}&interval=${timeframe}&limit=60`);
        const data = await res.json();
        setOhlcData(data.map((d: any[]) => ({ x: d[0], y: [parseFloat(d[1]), parseFloat(d[2]), parseFloat(d[3]), parseFloat(d[4])] })));
      } catch (error) { console.error("Failed to fetch history", error); }
    };
    fetchHistory();

    socket.on("ticker-update", (data: any) => {
      const newPrice = parseFloat(data.price);
      const timestamp = data.timestamp || Date.now();

      setTicker((prev) => {
        const prevPrice = parseFloat(prev.price);
        if (newPrice > prevPrice) setPriceDirection("up");
        else if (newPrice < prevPrice) setPriceDirection("down");

        if (isAlertActiveRef.current && alertPriceRef.current) {
          const target = parseFloat(alertPriceRef.current);
          if ((prevPrice < target && newPrice >= target) || (prevPrice > target && newPrice <= target) || (prevPrice === target)) {
            window.alert(`🚨 Target Reached! ${activeSymbol} is now at $${newPrice}`);
            if (Notification.permission === "granted") new Notification("Trade Alert", { body: `Target Reached: $${newPrice}` });
            setIsAlertActive(false);
            isAlertActiveRef.current = false;
          }
        }
        return data;
      });

      setOhlcData((prev) => {
        if (prev.length === 0) return prev;
        const msMap: Record<string, number> = { "1m": 60000, "15m": 900000, "1h": 3600000, "1d": 86400000 };
        const intervalMs = msMap[timeframe];
        const currentInterval = Math.floor(timestamp / intervalMs) * intervalMs;
        const lastCandle = prev[prev.length - 1];

        if (lastCandle.x !== currentInterval) return [...prev.slice(-60), { x: currentInterval, y: [newPrice, newPrice, newPrice, newPrice] }];
        else return [...prev.slice(0, -1), { x: lastCandle.x, y: [lastCandle.y[0], Math.max(lastCandle.y[1], newPrice), Math.min(lastCandle.y[2], newPrice), newPrice] }];
      });
    });

    socket.on("orderbook-update", (data: any) => setOrderBook(data));

    return () => {
      socket.off("ticker-update");
      socket.off("orderbook-update");
    };
  }, [activeSymbol, timeframe]);

  const smaData = ohlcData.map((candle, index, array) => {
    const period = 5;
    if (index < period - 1) return { x: candle.x, y: null }; 
    let sum = 0;
    for (let i = 0; i < period; i++) sum += array[index - i].y[3];
    return { x: candle.x, y: Number((sum / period).toFixed(4)) };
  });

  const chartOptions = {
    chart: { background: 'transparent', animations: { enabled: false }, toolbar: { show: false } },
    theme: { mode: 'dark' as 'dark' },
    xaxis: { type: 'datetime' as 'datetime', labels: { style: { colors: '#9ca3af' } } },
    yaxis: { tooltip: { enabled: true }, labels: { style: { colors: '#9ca3af' }, formatter: (val: number | null) => val ? `$${Number(val).toFixed(4)}` : '' } },
    grid: { borderColor: '#374151', strokeDashArray: 4 },
    plotOptions: { candlestick: { colors: { upward: '#10b981', downward: '#ef4444' } } },
    stroke: { width: [1, 3], curve: 'smooth' as 'smooth' },
    colors: ['#10b981', '#3b82f6'],
  };

  return (
    <main className="flex min-h-screen bg-gray-950 text-white font-sans">
      <div className="w-64 bg-gray-900 border-r border-gray-800 p-6 flex flex-col gap-4 shadow-xl z-10 overflow-y-auto">
        <button onClick={onBack} className="flex items-center gap-2 text-gray-400 hover:text-white transition-colors mb-4 border-b border-gray-800 pb-4">
          <span className="text-xl">←</span> Back to Markets
        </button>
        <h2 className="text-xl font-bold text-blue-400 mb-2">Watchlist</h2>
        {WATCHLIST.map((coin) => (
          <button key={coin.id} onClick={() => setActiveSymbol(coin.id)} className={`text-left px-4 py-3 rounded-lg font-semibold transition-all duration-200 ${activeSymbol === coin.id ? "bg-blue-600 text-white shadow-md shadow-blue-500/20" : "bg-gray-800 text-gray-400 hover:bg-gray-700 hover:text-white"}`}>
            {coin.id}
          </button>
        ))}
        <div className="mt-4 bg-gray-800 p-4 rounded-xl border border-gray-700 mb-10">
          <h3 className="text-sm font-bold text-gray-300 mb-2">Set Price Alert</h3>
          <input type="number" placeholder="Target Price..." value={alertPrice} onChange={(e) => setAlertPrice(e.target.value)} disabled={isAlertActive} className="w-full bg-gray-900 text-white border border-gray-600 rounded p-2 text-sm mb-3 focus:outline-none focus:border-blue-500" />
          <button onClick={() => { if (!isAlertActive && alertPrice) { if (Notification.permission !== "granted") Notification.requestPermission(); setIsAlertActive(true); } else setIsAlertActive(false); }} className={`w-full py-2 rounded text-sm font-bold transition-colors ${isAlertActive ? "bg-red-600 hover:bg-red-500" : "bg-blue-600 hover:bg-blue-500"}`}>
            {isAlertActive ? "Cancel Alert" : "Activate Alert"}
          </button>
        </div>
      </div>
      <div className="flex-1 p-8 overflow-y-auto">
        <div className="flex flex-col xl:flex-row gap-6 w-full max-w-7xl mx-auto">
          <div className="flex flex-col w-full xl:w-2/3 gap-6">
            <div className="bg-gray-900 border border-gray-800 p-6 rounded-xl shadow-2xl text-center relative">
              <h2 className="text-2xl text-gray-400 mb-1 font-bold tracking-wider">{ticker.symbol}</h2>
              <p className={`text-5xl lg:text-6xl font-mono font-bold drop-shadow-md transition-colors duration-200 ${priceDirection === "up" ? "text-green-500" : priceDirection === "down" ? "text-red-500" : "text-white"}`}>${ticker.price}</p>
            </div>
            <div className="bg-gray-900 border border-gray-800 p-4 rounded-xl shadow-lg w-full">
              <div className="flex justify-between items-center mb-4 ml-2">
                <h3 className="text-gray-400 font-semibold hidden sm:block">Live Candles & SMA</h3>
                <div className="flex gap-2 bg-gray-800 p-1 rounded-lg">
                  {TIMEFRAMES.map((tf) => (
                    <button key={tf.value} onClick={() => setTimeframe(tf.value)} className={`px-3 py-1 text-sm font-bold rounded transition-colors ${timeframe === tf.value ? "bg-blue-600 text-white" : "text-gray-400 hover:text-white hover:bg-gray-700"}`}>{tf.label}</button>
                  ))}
                </div>
              </div>
              <div className="w-full h-[400px]">
                {/* @ts-ignore */}
                <ReactApexChart options={chartOptions} series={[{ name: 'Price', type: 'candlestick', data: ohlcData }, { name: 'SMA', type: 'line', data: smaData }]} type="line" height="100%" width="100%" />
              </div>
            </div>
          </div>
          <div className="w-full xl:w-1/3 flex flex-col gap-4">
            <div className="bg-gray-900 border border-gray-800 p-4 rounded-xl shadow-lg">
              <h3 className="text-center text-red-400 font-bold mb-4 border-b border-gray-700 pb-2">Asks (Sell)</h3>
              <div className="flex justify-between text-xs text-gray-500 mb-2 px-2"><span>Price</span><span>Volume</span></div>
              {orderBook.asks.map((ask) => (
                <div key={ask.id} className="flex justify-between font-mono text-sm px-2 py-1 hover:bg-gray-800 rounded"><span className="text-red-500">{ask.price}</span><span className="text-gray-300">{ask.vol}</span></div>
              ))}
            </div>
            <div className="bg-gray-900 border border-gray-800 p-4 rounded-xl shadow-lg">
              <h3 className="text-center text-green-400 font-bold mb-4 border-b border-gray-700 pb-2">Bids (Buy)</h3>
              <div className="flex justify-between text-xs text-gray-500 mb-2 px-2"><span>Volume</span><span>Price</span></div>
              {orderBook.bids.map((bid) => (
                <div key={bid.id} className="flex justify-between font-mono text-sm px-2 py-1 hover:bg-gray-800 rounded"><span className="text-gray-300">{bid.vol}</span><span className="text-green-500">{bid.price}</span></div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}