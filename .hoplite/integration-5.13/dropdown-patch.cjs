const fs=require('fs');const file=process.argv[2]||'original-file-animation-fixed.user.js';let s=fs.readFileSync(file,'utf8');
const marker='    function updateStakeWalletBalances(root = document) {';
if(!s.includes('function syncATHRAdditionalWalletOptions('))s=s.replace(marker,fs.readFileSync('.hoplite/integration-5.13/dropdown-source.js','utf8')+'\n\n'+marker);
s=s.replace("        filterUnsupportedStakeCurrencies(root);\n        syncATHRNativeWalletOverview(root);", "        filterUnsupportedStakeCurrencies(root);\n        syncATHRAdditionalWalletOptions(root);\n        syncATHRNativeWalletOverview(root);");fs.writeFileSync(file,s);
