const fs=require('fs'),acorn=require('../animation-tools/node_modules/acorn');
const file='original-file-animation-fixed.user.js';let s=fs.readFileSync(file,'utf8');
const ast=acorn.parse(s,{ecmaVersion:'latest'});let fn;function walk(n){if(!n||typeof n!=='object')return;if(n.type==='FunctionDeclaration'&&n.id.name==='installATHRV572NativeVisualFixes')fn=n;for(const v of Object.values(n)){if(Array.isArray(v))v.forEach(walk);else if(v&&typeof v==='object')walk(v);}}walk(ast);
let body=s.slice(fn.start,fn.end),at=body.lastIndexOf('        `;');if(at<0)throw Error('Missing native styles');
const css=`
            /* Native tile faces paint over the cover; selected color must reach every face. */
            [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]) {
                --color-game-grey-300: #a32eff;
                --color-game-grey-400: #9000ff;
                --color-game-grey-500: #5b00a3;
            }
            [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]) .cover.idle,
            [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]) .cover.idle .tile-top {
                background: #9000ff !important;
                background-image: none !important;
            }
            [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]) .cover.idle {
                box-shadow: 0 var(--shadow, .3em) #5b00a3 !important;
            }
            [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]) .cover.idle .tile-bottom {
                background: #5b00a3 !important;
                background-image: none !important;
            }
            @media (hover: hover) {
                [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]):hover .cover.idle,
                [data-testid="game-mines-board"] > button.tile:is(.selected, [data-selected="true"]):hover .cover.idle .tile-top {
                    background: #a32eff !important;
                }
            }
`;
body=body.slice(0,at)+css+body.slice(at);s=s.slice(0,fn.start)+body+s.slice(fn.end);acorn.parse(s,{ecmaVersion:'latest'});fs.writeFileSync(file,s);
