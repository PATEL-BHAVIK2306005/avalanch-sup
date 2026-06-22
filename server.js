const express = require('express');
const path = require('path');
const app = express();
const PORT = process.env.PORT || 3000;

// Enable JSON middleware and static files
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// ─────────────────────────────────────────────────────────────────────────────
// BACKEND IN-MEMORY STATE (Mock Database)
// ─────────────────────────────────────────────────────────────────────────────
const db = {
  // walletAddress -> { balanceAVAX, balanceUSDC, balanceETH, balanceJOE, balanceSAVAX }
  balances: {},
  // List of transaction objects: { hash, type, details, amount, token, timestamp }
  transactions: [],
  // walletAddress -> { liquidStaked: number, nativeStaked: number, rewards: number, lastUpdate: number }
  staking: {},
  // txHash -> { fromNetwork, toNetwork, amount, token, progress, status, timestamp }
  bridges: {}
};

// Default tokens list with rates relative to AVAX (1 AVAX = rate units of target)
const TOKENS = {
  AVAX: { name: 'Avalanche', symbol: 'AVAX', rate: 1.0, color: '#e84142', icon: 'A', balance: 100.0 },
  'ETH.e': { name: 'Ethereum (Bridge)', symbol: 'ETH.e', rate: 0.01193, color: '#627eea', icon: 'E', balance: 1.5 },
  USDC: { name: 'USD Coin', symbol: 'USDC', rate: 28.47, color: '#2775ca', icon: 'U', balance: 500.0 },
  JOE: { name: 'Trader Joe', symbol: 'JOE', rate: 45.2, color: '#4caf50', icon: 'J', balance: 1200.0 },
  sAVAX: { name: 'Staked AVAX', symbol: 'sAVAX', rate: 0.98, color: '#e84142', icon: 'S', balance: 0.0 }
};

// Simulated base metrics (dynamic)
let avaxBasePrice = 28.47;
let globalTVL = 842350000; // $842.35M
let volume24h = 214150000; // $214.15M
let peakTPS = 6500;

// Accrue staking rewards periodically (backend side logic)
function accrueRewards(address) {
  if (!db.staking[address]) return;
  const now = Date.now();
  const position = db.staking[address];
  const elapsedSeconds = (now - position.lastUpdate) / 1000;
  
  // Staking rewards calculation
  // Liquid: 8.2% APY, Native: 9.8% APY
  const liquidRewards = position.liquidStaked * (0.082 / (365 * 24 * 3600)) * elapsedSeconds;
  const nativeRewards = position.nativeStaked * (0.098 / (365 * 24 * 3600)) * elapsedSeconds;
  
  position.rewards += (liquidRewards + nativeRewards);
  position.lastUpdate = now;
}

// Helper to initialize custom user wallet state on server
function initWallet(address) {
  const cleanAddr = address.toLowerCase();
  if (!db.balances[cleanAddr]) {
    db.balances[cleanAddr] = {
      AVAX: 100.0,
      'ETH.e': 1.5,
      USDC: 500.0,
      JOE: 1200.0,
      sAVAX: 0.0
    };
  }
  if (!db.staking[cleanAddr]) {
    db.staking[cleanAddr] = {
      liquidStaked: 0.0,
      nativeStaked: 0.0,
      rewards: 0.0,
      lastUpdate: Date.now()
    };
  }
}

// ─────────────────────────────────────────────────────────────────────────────
// REST API ENDPOINTS
// ─────────────────────────────────────────────────────────────────────────────

// 1. Get Live Platform Statistics
app.get('/api/stats', (req, res) => {
  // Add slight random fluctuation to metrics
  const priceChange = (Math.random() - 0.48) * 0.15;
  avaxBasePrice = Math.max(10, Math.min(100, avaxBasePrice + priceChange));
  const avaxPct = ((priceChange / avaxBasePrice) * 100).toFixed(2);
  
  const tvlChange = (Math.random() - 0.5) * 50000;
  globalTVL += tvlChange;
  
  const currentTPS = Math.round(4500 + (Math.random() - 0.5) * 800);
  if (currentTPS > peakTPS) peakTPS = currentTPS;

  res.json({
    avaxPrice: avaxBasePrice.toFixed(2),
    avaxChange: (priceChange >= 0 ? '▲ ' : '▼ ') + Math.abs(avaxPct) + '%',
    avaxTrendUp: priceChange >= 0,
    tvl: (globalTVL / 1e6).toFixed(2) + 'M',
    tvlChange: tvlChange >= 0 ? '▲ 3.4% today' : '▼ 0.2% today', // simulation placeholder
    volume: (volume24h / 1e6).toFixed(2) + 'M',
    volumeChange: '▼ 1.2% today',
    tps: currentTPS.toLocaleString(),
    peakTPS: peakTPS.toLocaleString()
  });
});

// 2. Get Liquidity Pools Information
app.get('/api/pools', (req, res) => {
  res.json([
    { id: 'avax-eth', pair: 'AVAX / ETH.e', tvl: '$132.4M', volume: '$18.2M', apy: '24.1%', tokens: ['AVAX', 'ETH.e'] },
    { id: 'avax-usdc', pair: 'AVAX / USDC', tvl: '$204.1M', volume: '$41.3M', apy: '18.6%', tokens: ['AVAX', 'USDC'] },
    { id: 'btc-usdc', pair: 'BTC.b / USDC', tvl: '$88.7M', volume: '$9.8M', apy: '11.4%', tokens: ['BTC.b', 'USDC'] },
    { id: 'joe-avax', pair: 'JOE / AVAX', tvl: '$22.3M', volume: '$3.1M', apy: '38.2%', tokens: ['JOE', 'AVAX'] }
  ]);
});

// 3. Connect Wallet & Initialize State
app.post('/api/wallet/connect', (req, res) => {
  const { address } = req.body;
  if (!address) {
    return res.status(400).json({ error: 'Address is required' });
  }
  const cleanAddr = address.toLowerCase();
  initWallet(cleanAddr);
  res.json({ success: true, balances: db.balances[cleanAddr] });
});

// 4. Get Wallet Details (Balances & Staking positions)
app.get('/api/wallet/details/:address', (req, res) => {
  const address = req.params.address.toLowerCase();
  initWallet(address);
  accrueRewards(address);
  
  res.json({
    balances: db.balances[address],
    staking: db.staking[address]
  });
});

// 5. Calculate Swap Quotes
app.post('/api/swap/quote', (req, res) => {
  const { fromToken, toToken, amount } = req.body;
  
  if (!fromToken || !toToken || !amount || isNaN(amount) || amount <= 0) {
    return res.status(400).json({ error: 'Invalid input parameters' });
  }

  const fromMeta = TOKENS[fromToken];
  const toMeta = TOKENS[toToken];

  if (!fromMeta || !toMeta) {
    return res.status(400).json({ error: 'Unsupported tokens' });
  }

  // Calculate swap rate: Rate is normalized via AVAX
  // Target rate = (toToken.rate / fromToken.rate)
  const exactRate = toMeta.rate / fromMeta.rate;
  const quoteAmount = amount * exactRate;
  
  // Price impact based on swap size (simulated)
  const priceImpact = Math.min(99.9, Math.max(0.01, (amount * 0.005))).toFixed(2);
  const fee = (amount * 0.003).toFixed(5);

  res.json({
    rate: exactRate.toFixed(6),
    receiveAmount: quoteAmount.toFixed(6),
    priceImpact: priceImpact + '%',
    networkFee: `~$${fee}`,
    route: `${fromToken} → USDC → ${toToken}`
  });
});

// 6. Execute Swaps
app.post('/api/swap/execute', (req, res) => {
  const { address, fromToken, toToken, amount, slippage } = req.body;
  
  if (!address || !fromToken || !toToken || !amount || amount <= 0) {
    return res.status(400).json({ error: 'Missing required execution parameters' });
  }

  const cleanAddr = address.toLowerCase();
  initWallet(cleanAddr);
  
  const userBalances = db.balances[cleanAddr];
  if (!userBalances[fromToken] || userBalances[fromToken] < amount) {
    return res.status(400).json({ error: 'Insufficient token balance for this swap' });
  }

  const fromMeta = TOKENS[fromToken];
  const toMeta = TOKENS[toToken];
  
  const exactRate = toMeta.rate / fromMeta.rate;
  const quoteAmount = amount * exactRate;

  // Perform transfer internally on server DB
  userBalances[fromToken] -= parseFloat(amount);
  userBalances[toToken] = (userBalances[toToken] || 0) + quoteAmount;

  // Log transaction
  const txHash = '0x' + Array.from({length:64}, () => '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
  const tx = {
    hash: txHash,
    type: 'Swap',
    details: `Swapped ${parseFloat(amount).toFixed(4)} ${fromToken} for ${quoteAmount.toFixed(4)} ${toToken}`,
    amount,
    token: fromToken,
    timestamp: new Date().toLocaleString()
  };
  
  db.transactions.unshift(tx);
  res.json({ success: true, txHash, balances: userBalances });
});

// 7. Execute Staking
app.post('/api/stake/execute', (req, res) => {
  const { address, type, amount } = req.body; // type: 'liquid' or 'native'
  
  if (!address || !type || !amount || amount <= 0) {
    return res.status(400).json({ error: 'Missing staking details' });
  }

  const cleanAddr = address.toLowerCase();
  initWallet(cleanAddr);
  accrueRewards(cleanAddr);

  const userBalances = db.balances[cleanAddr];
  if (userBalances.AVAX < amount) {
    return res.status(400).json({ error: 'Insufficient AVAX to complete stake' });
  }

  // Minimum logic
  const min = type === 'native' ? 25 : 0.1;
  if (amount < min) {
    return res.status(400).json({ error: `Minimum staking requirement is ${min} AVAX` });
  }

  // Update balances
  userBalances.AVAX -= parseFloat(amount);
  
  const stakePos = db.staking[cleanAddr];
  if (type === 'liquid') {
    stakePos.liquidStaked += parseFloat(amount);
    userBalances.sAVAX += parseFloat(amount); // mint sAVAX
  } else {
    stakePos.nativeStaked += parseFloat(amount);
  }
  stakePos.lastUpdate = Date.now();

  // Log transaction
  const txHash = '0x' + Array.from({length:64}, () => '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
  const tx = {
    hash: txHash,
    type: type === 'liquid' ? 'Liquid Stake' : 'Native Stake',
    details: `Staked ${parseFloat(amount).toFixed(2)} AVAX (${type === 'liquid' ? 'Liquid sAVAX minted' : 'Native delegation'})`,
    amount,
    token: 'AVAX',
    timestamp: new Date().toLocaleString()
  };
  db.transactions.unshift(tx);

  res.json({
    success: true,
    txHash,
    balances: userBalances,
    staking: stakePos
  });
});

// 8. Claim Staking Rewards
app.post('/api/stake/claim', (req, res) => {
  const { address } = req.body;
  if (!address) return res.status(400).json({ error: 'Address required' });
  
  const cleanAddr = address.toLowerCase();
  initWallet(cleanAddr);
  accrueRewards(cleanAddr);
  
  const stakePos = db.staking[cleanAddr];
  const claimable = stakePos.rewards;
  
  if (claimable <= 0) {
    return res.status(400).json({ error: 'No claimable rewards accrued' });
  }
  
  stakePos.rewards = 0;
  db.balances[cleanAddr].AVAX += claimable;
  
  const txHash = '0x' + Array.from({length:64}, () => '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
  const tx = {
    hash: txHash,
    type: 'Claim Rewards',
    details: `Claimed ${claimable.toFixed(6)} AVAX rewards`,
    amount: claimable,
    token: 'AVAX',
    timestamp: new Date().toLocaleString()
  };
  db.transactions.unshift(tx);
  
  res.json({ success: true, txHash, rewardClaimed: claimable, balances: db.balances[cleanAddr] });
});

// 9. Execute Cross-Chain Bridges
app.post('/api/bridge/execute', (req, res) => {
  const { address, fromNetwork, toNetwork, token, amount } = req.body;
  
  if (!address || !fromNetwork || !toNetwork || !token || !amount || amount <= 0) {
    return res.status(400).json({ error: 'Missing bridge details' });
  }

  const cleanAddr = address.toLowerCase();
  initWallet(cleanAddr);

  // Validate balance
  const userBalances = db.balances[cleanAddr];
  if (!userBalances[token] || userBalances[token] < amount) {
    return res.status(400).json({ error: 'Insufficient balance to bridge' });
  }

  // Deduct balance on source network simulation
  userBalances[token] -= parseFloat(amount);

  const txHash = '0x' + Array.from({length:64}, () => '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
  
  db.bridges[txHash] = {
    address: cleanAddr,
    fromNetwork,
    toNetwork,
    token,
    amount,
    progress: 0,
    status: 'Pending',
    timestamp: Date.now()
  };

  const tx = {
    hash: txHash,
    type: 'Bridge Init',
    details: `Bridge ${amount} ${token} from ${fromNetwork} to ${toNetwork}`,
    amount,
    token,
    timestamp: new Date().toLocaleString()
  };
  db.transactions.unshift(tx);

  res.json({ success: true, txHash, balances: userBalances });
});

// 10. Query Cross-Chain Bridge Progress/Confirmations
app.get('/api/bridge/status/:txHash', (req, res) => {
  const txHash = req.params.txHash;
  const bridge = db.bridges[txHash];
  
  if (!bridge) {
    return res.status(404).json({ error: 'Bridge transaction not found' });
  }

  // Progress transaction blocks simulation
  if (bridge.status === 'Pending') {
    bridge.progress += 20;
    if (bridge.progress >= 100) {
      bridge.progress = 100;
      bridge.status = 'Completed';
      
      // If we bridge TO Avalanche, update balance on AVAX DB side
      // In a real system, you would credit destination balance.
      const cleanAddr = bridge.address;
      if (bridge.toNetwork.includes('Avalanche')) {
        db.balances[cleanAddr][bridge.token] = (db.balances[cleanAddr][bridge.token] || 0) + parseFloat(bridge.amount);
      }
    }
  }

  res.json({
    status: bridge.status,
    progress: bridge.progress,
    confirmations: Math.round((bridge.progress / 100) * 15)
  });
});

// 11. Get Transaction History
app.get('/api/transactions', (req, res) => {
  res.json(db.transactions.slice(0, 10));
});

// ─────────────────────────────────────────────────────────────────────────────
// FRONTEND SERVING (UI Code Integration)
// ─────────────────────────────────────────────────────────────────────────────
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Start Express Server
app.listen(PORT, () => {
  console.log(`=======================================================`);
  console.log(` AvaFi App running at http://localhost:${PORT}`);
  console.log(` Single-File Backend Server successfully initialized.`);
  console.log(`=======================================================`);
});
