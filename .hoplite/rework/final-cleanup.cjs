const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');const file='original-file-animation-fixed.user.js';let s=fs.readFileSync(file,'utf8');const ast=acorn.parse(s,{ecmaVersion:'latest'}),nodes=new Map();function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration')nodes.set(n.id.name,n);for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(ast);
const edits=[];const balance=nodes.get('updateBalanceUI');edits.push([balance.start,balance.end,`function updateBalanceUI() {
        if (!isATHRRuntimeActive()) return;
        applyATHRV54Appearance();
        if (settings.enableFakeBalance) {
            syncActiveGameCurrencyFromDOM();
            refreshCurrencyControls();
            syncGameCurrencyAdornments();
            updateStakeWalletOverviewBalance(document);
            refreshHeaderWalletPanel();
            updateLTCButtonBalance();
            validateBetAmount();
            refreshBetSessionUI();
        }
        saveBalance();
        refreshATHRReplacementWallet();
    }`]);
const empty=nodes.get('createEmptyCryptoBalances');edits.push([empty.start,empty.end,'']);edits.sort((a,b)=>b[0]-a[0]).forEach(([a,b,t])=>s=s.slice(0,a)+t+s.slice(b));
s=s.replace('    // Stored balances and payout math remain in USD, so changing the view never\n    // changes a wallet balance or an active bet.', '    // Native wallet amounts stay in ATHR26; Mines calculations use USD snapshots.');s=s.replace('    // Save all independent ATHR wallet balances while keeping the old single-\n    // balance key for backward compatibility with existing installs.', '    // ATHR26 is the only writable wallet store; unchanged snapshots need no write.');
// The loss branch never credits a payout, so it needs no conversion snapshot.
s=s.replace(/(const completedBetCurrency = getBetSessionCurrency\(\);\n)\s*const completedWalletRate =[^\n]+;\n(\s*const betAmount = activeBetSession.betAmount;)/, '$1$2');
s=s.replace(/^(\s*)const completedBetCurrency = getBetSessionCurrency\(\);\n\s*const completedWalletRate =/gm,'$1const completedBetCurrency = getBetSessionCurrency();\n$1const completedWalletRate =');
s=s.replace(/^[\t ]+$/gm,'').replace(/\n{4,}/g,'\n\n\n');acorn.parse(s,{ecmaVersion:'latest'});fs.writeFileSync(file,s);console.log('Removed legacy balance render passes and unused helpers; one wallet store remains');
