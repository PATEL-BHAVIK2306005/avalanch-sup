// ─── STATE VARIABLES ───
let walletConnected = false;
let walletAddr = '';
let activeTab = 'swap';
let tokenPickerDirection = 'from'; 

// Available Token meta
const tokenMetadata = {
  AVAX: { symbol: 'AVAX', name: 'Avalanche', rate: 1.0, color: '#e84142', icon: 'A' },
  'ETH.e': { symbol: 'ETH.e', name: 'Ethereum (Bridge)', rate: 0.01193, color: '#627eea', icon: 'E' },
  USDC: { symbol: 'USDC', name: 'USD Coin', rate: 28.47, color: '#2775ca', icon: 'U' },
  JOE: { symbol: 'JOE', name: 'Trader Joe', rate: 45.2, color: '#4caf50', icon: 'J' },
  sAVAX: { symbol: 'sAVAX', name: 'Staked AVAX', rate: 0.98, color: '#e84142', icon: 'S' }
};

let selectedFromToken = 'AVAX';
let selectedToToken = 'ETH.e';

// ─── TABS MANAGEMENT ───
function switchTab(id, el) {
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
  document.getElementById('panel-' + id).classList.add('active');
  el.classList.add('active');
  activeTab = id;
  
  if (id === 'pools') {
    fetchPools();
  }
}

// ─── MINI CHARTS RENDER ───
const chartData = [
  [40, 55, 45, 60, 50, 70, 65, 80, 72, 90, 85, 95],
  [60, 55, 70, 65, 80, 75, 90, 85, 95, 88, 92, 96],
  [90, 80, 85, 70, 75, 65, 60, 55, 70, 65, 60, 58],
  [50, 60, 55, 70, 65, 80, 75, 85, 90, 88, 95, 100]
];

['chart1', 'chart2', 'chart3', 'chart4'].forEach((id, i) => {
  const el = document.getElementById(id);
  const data = chartData[i];
  const max = Math.max(...data);
  data.forEach((v, j) => {
    const bar = document.createElement('div');
    bar.className = 'bar' + (j === data.length - 1 ? ' accent' : '');
    bar.style.height = Math.round((v / max) * 100) + '%';
    el.appendChild(bar);
  });
});

// ─── BACKEND POLLING FOR LIVE PLATFORM STATISTICS ───
async function fetchStats() {
  try {
    const response = await fetch('/api/stats');
    const data = await response.json();
    
    document.getElementById('tvlVal').innerText = '$' + data.tvl;
    document.getElementById('tvlChange').innerText = data.tvlChange;
    
    document.getElementById('avaxPrice').innerText = '$' + data.avaxPrice;
    const avaxEl = document.getElementById('avaxChange');
    avaxEl.innerText = data.avaxChange;
    avaxEl.className = 'stat-change ' + (data.avaxTrendUp ? 'up' : 'down');
    
    document.getElementById('volumeVal').innerText = '$' + data.volume;
    document.getElementById('volumeChange').innerText = data.volumeChange;
    
    document.getElementById('tpsVal').innerText = data.tps;
    document.getElementById('tpsPeak').innerText = '▲ Peak ' + data.peakTPS + ' TPS';
  } catch (err) {
    console.warn("Stats API connection error:", err);
  }
}

// Poll metrics every 3 seconds
setInterval(fetchStats, 3000);
fetchStats();

// ─── WALLET ACCOUNT OPERATIONS ───
function openWalletModal() {
  document.getElementById('walletModal').classList.add('open');
}

function closeWalletModal() {
  document.getElementById('walletModal').classList.remove('open');
}

function closeIfBg(e) {
  if (e.target === document.getElementById('walletModal')) closeWalletModal();
}

async function connectWallet(type, existingAddr = null) {
  closeWalletModal();
  
  let selectedAddr = existingAddr;
  
  if (!selectedAddr) {
    if (type === 'MetaMask' && typeof window.ethereum !== 'undefined') {
      try {
        const accounts = await window.ethereum.request({ method: 'eth_requestAccounts' });
        selectedAddr = accounts[0];
      } catch (e) {
        showToast('Metamask connection rejected', '❌');
        return;
      }
    } else {
      // Simulate/mock browser address
      selectedAddr = '0x' + Array.from({length:40}, () => '0123456789abcdef'[Math.floor(Math.random()*16)]).join('');
    }
  }

  try {
    const res = await fetch('/api/wallet/connect', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: selectedAddr })
    });
    const data = await res.json();
    
    if (data.success) {
      walletAddr = selectedAddr;
      walletConnected = true;
      
      // Persist in localStorage for auto-connection
      localStorage.setItem('avafi_wallet_addr', walletAddr);
      localStorage.setItem('avafi_wallet_type', type);
      
      // Update header UI
      const shortAddr = walletAddr.slice(0, 6) + '…' + walletAddr.slice(-4);
      document.getElementById('walletSection').innerHTML = `
        <div class="wallet-addr" onclick="showToast('${walletAddr}', '📋')">
          <div class="wallet-dot"></div>
          <span>${shortAddr}</span>
        </div>
      `;
      
      showToast(`${type} connected successfully!`, '🦊');
      syncWalletData();
      
      // Start continuous sync of balances
      if (window.syncInterval) clearInterval(window.syncInterval);
      window.syncInterval = setInterval(syncWalletData, 5000);
    }
  } catch (err) {
    showToast('Backend authentication failed', '❌');
  }
}

async function syncWalletData() {
  if (!walletConnected || !walletAddr) return;
  try {
    const res = await fetch(`/api/wallet/details/${walletAddr}`);
    const data = await res.json();
    
    // Update token balances in UI
    const fromBalVal = data.balances[selectedFromToken];
    const toBalVal = data.balances[selectedToToken];
    
    document.getElementById('fromBalance').innerText = `Balance: ${fromBalVal ? fromBalVal.toFixed(4) : '0.00'} ${selectedFromToken}`;
    document.getElementById('toBalance').innerText = `Balance: ${toBalVal ? toBalVal.toFixed(4) : '0.00'} ${selectedToToken}`;
    
    // Update Stake balances
    document.getElementById('stakedAmt').innerText = `${(data.staking.liquidStaked + data.staking.nativeStaked).toFixed(2)} AVAX`;
    document.getElementById('rewardsAmt').innerText = `${data.staking.rewards.toFixed(6)} AVAX`;
    
    // Update transaction log
    fetchTransactions();
  } catch (err) {
    console.warn("Sync wallet connection error");
  }
}

// ─── SWAP FLOW AND QUOTATION LOGIC ───
async function fetchQuote() {
  const fromAmt = parseFloat(document.getElementById('fromAmt').value);
  
  if (!fromAmt || fromAmt <= 0) {
    document.getElementById('toAmt').value = '';
    return;
  }

  try {
    const res = await fetch('/api/swap/quote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fromToken: selectedFromToken,
        toToken: selectedToToken,
        amount: fromAmt
      })
    });
    const quote = await res.json();
    
    if (quote.error) {
      showToast(quote.error, '⚠️');
      return;
    }

    document.getElementById('toAmt').value = quote.receiveAmount;
    document.getElementById('infoRate').innerText = `1 ${selectedFromToken} = ${quote.rate} ${selectedToToken}`;
    document.getElementById('infoPriceImpact').innerText = quote.priceImpact;
    document.getElementById('infoFee').innerText = quote.networkFee;
    document.getElementById('infoRoute').innerText = quote.route;
  } catch (err) {
    console.warn("Quoting error:", err);
  }
}

async function doSwap() {
  if (!walletConnected) {
    openWalletModal();
    return;
  }

  const fromAmt = document.getElementById('fromAmt').value;
  if (!fromAmt || parseFloat(fromAmt) <= 0) {
    showToast('Enter a valid amount to swap', '⚠️');
    return;
  }

  try {
    const res = await fetch('/api/swap/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: walletAddr,
        fromToken: selectedFromToken,
        toToken: selectedToToken,
        amount: fromAmt,
        slippage: 0.5
      })
    });
    const data = await res.json();
    
    if (data.error) {
      showToast(data.error, '❌');
      return;
    }

    showToast(`Swap of ${parseFloat(fromAmt).toFixed(4)} ${selectedFromToken} submitted!`, '✅');
    document.getElementById('fromAmt').value = '';
    document.getElementById('toAmt').value = '';
    syncWalletData();
  } catch (err) {
    showToast('Swap execution backend error', '❌');
  }
}

function flipTokens() {
  const fromSymbol = selectedFromToken;
  const toSymbol = selectedToToken;
  
  // Set UI tokens state
  updateTokenSelection('from', toSymbol);
  updateTokenSelection('to', fromSymbol);
  
  fetchQuote();
}

// ─── TOKEN SELECTION MODAL ───
function openTokenPicker(direction) {
  tokenPickerDirection = direction;
  document.getElementById('tokenSearchInput').value = '';
  filterTokens();
  document.getElementById('tokenModal').classList.add('open');
}

function closeTokenModal() {
  document.getElementById('tokenModal').classList.remove('open');
}

function closeIfBgToken(e) {
  if (e.target === document.getElementById('tokenModal')) closeTokenModal();
}

function filterTokens() {
  const filter = document.getElementById('tokenSearchInput').value.toLowerCase();
  const container = document.getElementById('tokenListContainer');
  container.innerHTML = '';
  
  Object.keys(tokenMetadata).forEach(symbol => {
    const t = tokenMetadata[symbol];
    if (t.symbol.toLowerCase().includes(filter) || t.name.toLowerCase().includes(filter)) {
      const item = document.createElement('div');
      item.className = 'token-item';
      item.onclick = () => selectToken(symbol);
      
      item.innerHTML = `
        <div class="token-item-left">
          <div class="token-icon" style="background:${t.color};color:#fff">${t.icon}</div>
          <div>
            <div class="token-item-name">${t.name}</div>
            <div class="token-item-symbol">${t.symbol}</div>
          </div>
        </div>
        <div style="font-size:12px;color:var(--avax-muted)">Rate: ${t.rate}</div>
      `;
      container.appendChild(item);
    }
  });
}

function selectToken(symbol) {
  closeTokenModal();
  updateTokenSelection(tokenPickerDirection, symbol);
  fetchQuote();
}

function updateTokenSelection(direction, symbol) {
  const meta = tokenMetadata[symbol];
  if (direction === 'from') {
    selectedFromToken = symbol;
    document.getElementById('fromTokenIcon').innerText = meta.icon;
    document.getElementById('fromTokenIcon').style.background = meta.color;
    document.getElementById('fromTokenText').innerText = symbol;
  } else {
    selectedToToken = symbol;
    document.getElementById('toTokenIcon').innerText = meta.icon;
    document.getElementById('toTokenIcon').style.background = meta.color;
    document.getElementById('toTokenText').innerText = symbol;
  }
  syncWalletData();
}

// ─── STAKING CORE OPERATIONS ───
async function doStake(type) {
  if (!walletConnected) {
    openWalletModal();
    return;
  }

  const inputId = type === 'liquid' ? 'lsAmt' : 'nsAmt';
  const amount = document.getElementById(inputId).value;

  if (!amount || parseFloat(amount) <= 0) {
    showToast('Enter a valid amount to stake', '⚠️');
    return;
  }

  try {
    const res = await fetch('/api/stake/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: walletAddr,
        type,
        amount
      })
    });
    const data = await res.json();
    
    if (data.error) {
      showToast(data.error, '❌');
      return;
    }

    showToast(`Successfully staked ${amount} AVAX!`, '⬡');
    document.getElementById(inputId).value = '';
    syncWalletData();
  } catch (err) {
    showToast('Staking execution backend error', '❌');
  }
}

async function claimRewards() {
  if (!walletConnected) return;
  try {
    const res = await fetch('/api/stake/claim', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: walletAddr })
    });
    const data = await res.json();
    
    if (data.error) {
      showToast(data.error, '❌');
      return;
    }
    
    showToast(`Claimed ${data.rewardClaimed.toFixed(4)} AVAX staking rewards!`, '✅');
    syncWalletData();
  } catch (err) {
    showToast('Claim rewards API error', '❌');
  }
}

// Epoch simulated countdown timer
let minCountdown = 862;
setInterval(() => {
  if (minCountdown > 0) minCountdown--;
  const hrs = Math.floor(minCountdown / 60);
  const mins = minCountdown % 60;
  document.getElementById('epochTimer').innerText = `${hrs}h ${mins}m`;
}, 60000);

// ─── LIQUIDITY POOLS RENDERING ───
async function fetchPools() {
  try {
    const res = await fetch('/api/pools');
    const pools = await res.json();
    
    const table = document.getElementById('poolTableBody');
    table.innerHTML = `
      <div class="pool-header">
        <span>Pool</span>
        <span>TVL</span>
        <span>Volume 24h</span>
        <span>APY</span>
        <span>Action</span>
      </div>
    `;

    pools.forEach(p => {
      const row = document.createElement('div');
      row.className = 'pool-row';
      
      const tokenIconsHTML = p.tokens.map(t => {
        const m = tokenMetadata[t] || { color: '#888', icon: 'T' };
        return `<div class="token-icon" style="background:${m.color};color:#fff;font-size:9px">${m.icon}</div>`;
      }).join('');

      row.innerHTML = `
        <div class="pool-pair">
          <div class="pool-icons">${tokenIconsHTML}</div>
          <span>${p.pair}</span>
        </div>
        <span>${p.tvl}</span>
        <span>${p.volume}</span>
        <span><div class="apy-pill">${p.apy}</div></span>
        <span><button class="btn btn-outline btn-sm" onclick="depositLiquidity('${p.pair}')">Deposit</button></span>
      `;
      table.appendChild(row);
    });
  } catch (err) {
    console.warn("Failed to load liquidity pools list");
  }
}

function depositLiquidity(pairName) {
  showToast(`Opening deposit vault for ${pairName}…`, '💧');
}

// ─── CROSS-CHAIN BRIDGE OPERATIONS ───
let bridgeProgressInterval;

function updateBridgeTokens() {
  const fromNet = document.getElementById('bridgeFromNet').value;
  const tokenSymbol = fromNet.includes('Avalanche') ? 'AVAX' : 'USDC';
  
  document.getElementById('bridgeTokenSymbol').innerText = tokenSymbol;
  
  const icon = document.getElementById('bridgeTokenIcon');
  if (tokenSymbol === 'AVAX') {
    icon.innerText = 'A';
    icon.style.background = '#e84142';
  } else {
    icon.innerText = 'U';
    icon.style.background = '#2775ca';
  }
}

async function doBridge() {
  if (!walletConnected) {
    openWalletModal();
    return;
  }

  const fromNet = document.getElementById('bridgeFromNet').value;
  const toNet = document.getElementById('bridgeToNet').value;
  const amount = document.getElementById('bridgeAmt').value;
  const token = document.getElementById('bridgeTokenSymbol').innerText;

  if (fromNet === toNet) {
    showToast('Source and Destination networks must differ', '⚠️');
    return;
  }

  if (!amount || parseFloat(amount) <= 0) {
    showToast('Enter a valid amount to bridge', '⚠️');
    return;
  }

  try {
    const res = await fetch('/api/bridge/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        address: walletAddr,
        fromNetwork: fromNet,
        toNetwork: toNet,
        token,
        amount
      })
    });
    const data = await res.json();
    
    if (data.error) {
      showToast(data.error, '❌');
      return;
    }

    document.getElementById('bridgeDetails').innerText = `${amount} ${token} from ${fromNet} → ${toNet}`;
    document.getElementById('bridgeTrackerModal').classList.add('open');
    document.getElementById('bridgeCloseBtn').disabled = true;
    document.getElementById('bridgeCloseBtn').innerText = 'Waiting...';
    
    trackBridgeProgress(data.txHash);
    document.getElementById('bridgeAmt').value = '';
    syncWalletData();
  } catch (err) {
    showToast('Bridge backend service error', '❌');
  }
}

function trackBridgeProgress(txHash) {
  clearInterval(bridgeProgressInterval);
  
  bridgeProgressInterval = setInterval(async () => {
    try {
      const res = await fetch(`/api/bridge/status/${txHash}`);
      const statusData = await res.json();
      
      document.getElementById('bridgeProgressFill').style.width = statusData.progress + '%';
      document.getElementById('bridgeConfirmations').innerText = `${statusData.confirmations} / 15 confirmations`;
      document.getElementById('bridgeStatus').innerText = statusData.status;

      if (statusData.status === 'Completed') {
        clearInterval(bridgeProgressInterval);
        document.getElementById('bridgeCloseBtn').disabled = false;
        document.getElementById('bridgeCloseBtn').innerText = 'Done';
        showToast('Cross-chain bridge relay completed!', '🌉');
        syncWalletData();
      }
    } catch (err) {
      clearInterval(bridgeProgressInterval);
    }
  }, 2000);
}

function closeBridgeTrackerModal() {
  document.getElementById('bridgeTrackerModal').classList.remove('open');
}

// ─── TRANSACTION LEDGER INTEGRATION ───
async function fetchTransactions() {
  try {
    const res = await fetch('/api/transactions');
    const transactions = await res.json();
    const container = document.getElementById('txHistoryContainer');
    
    if (transactions.length === 0) {
      container.innerHTML = '<div style="color:var(--avax-muted);font-size:14px;text-align:center;padding:20px 0">No transaction logs on this account yet.</div>';
      return;
    }

    container.innerHTML = '';
    transactions.forEach(tx => {
      const item = document.createElement('div');
      item.className = 'history-item';
      
      item.innerHTML = `
        <div class="history-left">
          <span class="history-type">${tx.type}</span>
          <span class="history-details">${tx.details}</span>
          <span class="history-hash" onclick="showToast('Copied Hash!', '📋')">${tx.hash.slice(0, 16)}...</span>
        </div>
        <div class="history-right">
          <span class="history-date">${tx.timestamp}</span>
        </div>
      `;
      container.appendChild(item);
    });
  } catch (err) {
    console.warn("Ledger transaction list load error");
  }
}

// ─── TOAST NOTIFICATION ───
let toastTimer;
function showToast(msg, icon = '✅') {
  const t = document.getElementById('toast');
  document.getElementById('toastMsg').textContent = msg;
  document.getElementById('toastIcon').textContent = icon;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('show'), 3500);
}

// ─── AUTO-CONNECT LOGIC ───
window.addEventListener('DOMContentLoaded', () => {
  const savedAddr = localStorage.getItem('avafi_wallet_addr');
  const savedType = localStorage.getItem('avafi_wallet_type');
  
  if (savedAddr && savedType) {
    connectWallet(savedType, savedAddr);
  } else {
    // Generate a default simulated wallet automatically on first load
    connectWallet('Simulated Wallet');
  }
});
