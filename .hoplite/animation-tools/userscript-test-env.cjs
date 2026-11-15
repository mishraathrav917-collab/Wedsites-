module.exports=`
window.GM_getValue=(key,fallback)=>{try{const value=localStorage.getItem('fixture-gm-'+key);return value===null?fallback:JSON.parse(value);}catch{return fallback;}};
window.GM_setValue=(key,value)=>localStorage.setItem('fixture-gm-'+key,JSON.stringify(value));
window.GM_getResourceURL=()=>'';
window.GM_xmlhttpRequest=options=>{queueMicrotask(()=>options.onerror?.({status:0,statusText:'Offline test fixture'}));return {abort(){}};};
`;
