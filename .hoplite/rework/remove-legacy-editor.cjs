const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');
const file='original-file-animation-fixed.user.js';let s=fs.readFileSync(file,'utf8');
let ast=acorn.parse(s,{ecmaVersion:'latest'}),target;
function scan(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id.name==='createBalanceUI')target=n;for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(scan);else if(v&&typeof v==='object')scan(v);}}scan(ast);
let body=s.slice(target.start,target.end);
const top=body.indexOf('            <div class="athr-wallet-label">'),end=body.indexOf('            <div id="balance-settings">',top);
if(top<0||end<0)throw Error('Missing legacy editor markup');body=body.slice(0,top)+body.slice(end);
const quickHead=body.indexOf('                    <div class="settings-title">Quick Actions</div>');
if(quickHead>=0){const quickStart=body.lastIndexOf('                <div class="customization-section"',quickHead),quickEnd=body.indexOf('            <div id="balance-ui-footer">',quickHead);body=body.slice(0,quickStart)+'            </div>\n'+body.slice(quickEnd);}
for(const id of ['toggle-save-balance']){const at=body.indexOf(`id="${id}"`);if(at>=0){const a=body.lastIndexOf('                <label class="balance-toggle">',at),b=body.indexOf('                </label>',at)+'                </label>'.length;body=body.slice(0,a)+body.slice(b);}}
const legacyVars=new Set(['balanceInput','activeCurrencySelect','athrCoinGrid','setBalanceButton','saveBalanceToggle','quickAdd100Btn','quickAdd500Btn','quickResetBalanceBtn','quickMaxBalanceBtn','presetButtons']);
const local=acorn.parse('('+body+')',{ecmaVersion:'latest'}),edits=[];
const slice=n=>body.slice(n.start-1,n.end-1);
function remove(n){edits.push([n.start-1,n.end-1]);}
function clean(n){
 if(!n||typeof n!=='object')return;
 if(n.type==='VariableDeclaration'&&n.declarations.every(d=>legacyVars.has(d.id.name))){remove(n);return;}
 if(n.type==='IfStatement'&&n.test.type==='Identifier'&&legacyVars.has(n.test.name)){remove(n);return;}
 if(n.type==='FunctionDeclaration'&&n.id.name==='updateBalanceUIState'){remove(n);return;}
 if(n.type==='ExpressionStatement'&&n.expression.type==='CallExpression'){
  const c=n.expression.callee;
  if(c.type==='MemberExpression'&&c.object.type==='Identifier'&&legacyVars.has(c.object.name)){remove(n);return;}
  if(c.type==='Identifier'&&c.name==='updateBalanceUIState'){remove(n);return;}
 }
 for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(clean);else if(v&&typeof v==='object')clean(v);}
}
clean(local.body[0].expression.body);
edits.sort((a,b)=>b[0]-a[0]).forEach(([a,b])=>body=body.slice(0,a)+body.slice(b));
body=body.replaceAll('Open ATHR wallet deck','Open Mines tools').replaceAll('Show balance card on load','Show Mines tools on load').replaceAll('Automatically display this card when the page opens.','Automatically display Mines tools when the page opens.');
s=s.slice(0,target.start)+body+s.slice(target.end);
// Removed controls no longer need a second layer of hidden-wallet DOM and CSS.
s=s.replace(`                #balance-ui[data-athr-wallet-replaced] > :is(.athr-wallet-label, #athr-session-lock, #athr-coin-grid, .athr-balance-card, #athr-wallet-sync-status, #athr-native-mirror, #balance-controls, #quick-balance-presets, #balance-stats),
                #balance-ui[data-athr-wallet-replaced] .quick-actions-grid { display: none !important; }
`,'');
acorn.parse(s,{ecmaVersion:'latest'});fs.writeFileSync(file,s);console.log('Removed legacy editor markup, setters and preset handlers; retained Mines tools');
