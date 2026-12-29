// Generate the offline edition from the same modules, styles and artwork as /games/climate.
// Run with Node.js from the repository root. The output stays outside tracked source.
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import ts from 'typescript';

const lib='public/app/games/climate/', read=p=>fs.readFileSync(p,'utf8');
// Both offline files use the same table and the same game. Only the first screen differs.
const startWithExample=process.argv.includes('--table-review');
const entry=lib+'preview/main.js';
const modules={},assets={};
function asset(url){
 if(!assets[url])assets[url]='data:'+({ttf:'font/ttf',webp:'image/webp',png:'image/png',glb:'model/gltf-binary'})[url.split('.').pop()]+';base64,'+fs.readFileSync('public'+url).toString('base64');
 return assets[url];
}
// Bundle the renderer and the packed Blender export for offline use. No CDN or file:// fetches.
function bundleViewer(p){
 const kit='packages/climate-sentinel';
 const tools=path.resolve(process.env.CLIMATE_TOOLS||(fs.existsSync(kit+'/node_modules/three')?kit:'test-results/climate/toolchain'));
 if(!fs.existsSync(path.join(tools,'node_modules/three/package.json'))){
   throw new Error('Run npm ci --ignore-scripts --include=optional --prefix packages/climate-sentinel before building the offline table.');
 }
 const nodePath=path.join(tools,'node_modules');
 const three=path.resolve(path.dirname(createRequire(import.meta.url).resolve('three',{paths:[tools]})),'..');
 const info=JSON.parse(read(path.join(three,'package.json')));
 if(info.version!=='0.180.0')throw new Error('Use three@0.180.0 for the offline table');
 const executable=process.platform==='win32'?'esbuild.exe':'esbuild';
 const local=path.join(tools,'esbuild',executable);
 const platform=process.platform+'-'+process.arch;
 const installed=path.join(nodePath,'@esbuild',platform,process.platform==='win32'?'':'bin',executable);
 const cli=process.env.CLIMATE_ESBUILD||(fs.existsSync(local)?local:installed);
 const js=execFileSync(cli,[p,'--bundle','--platform=browser','--format=iife','--global-name=Viewer',
   '--target=es2022','--minify','--legal-comments=inline'],{
   encoding:'utf8',maxBuffer:8e6,env:{...process.env,NODE_PATH:nodePath},windowsHide:true
 });
 asset('/assets/climate/preview/observatory.glb');
 // Leave the lobby, recovery screen and handoff free of renderer initialization.
 return '/*! Three.js\n'+read(path.join(three,'LICENSE'))+'\n*/\n'+
   'let renderer;exports.viewer=()=>{if(!renderer){\n'+js+'\nrenderer=Viewer;}return renderer.viewer();};';
}
function visit(p){
 if(Object.hasOwn(modules,p))return;
 if(p===lib+'preview/webgl.js'){modules[p]=bundleViewer(p);return;}
 modules[p]='';
 let src=read(p);
 if(p===lib+'data.js') src=src.replace(/=> (`\/assets\/climate\/.*?`);/g,'=> localArt($1);')
   .replace(/const LOGO = (`[^`]+`);/,'const LOGO = localArt($1);');
 src=src.replace("art('/assets/nju-red-cross-emblem-128.webp')","art(localArt('/assets/nju-red-cross-emblem-128.webp'))");
 let js=ts.transpileModule(src,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 js=js.replace(/require\("([^"]+)"\)/g,(_,u)=>{
    if(!u.startsWith('.'))throw Error(u);
    const addr=path.posix.normalize(path.posix.join(path.posix.dirname(p),u));
    visit(addr);return 'use('+JSON.stringify(addr)+')';
 });
 modules[p]=js;
}
visit(entry);
for(const k of ['roles','weather','portraits'])for(const n of fs.readdirSync('public/assets/climate/'+k))if(n.endsWith('.webp')&&n!=='thunderstorm.webp')asset('/assets/climate/'+k+'/'+n);
asset('/assets/climate/thunderstorm.png');asset('/assets/climate/logo.webp');asset('/assets/nju-red-cross-emblem-128.webp');
const styles=read('public/styles/climate.css')+'\n'+read(lib+'preview/table.css');
const css=styles.replace(/url\('([^']+)'\)/g,(_,p)=>'url("'+asset(p)+'")');
const out=path.resolve('test-results', 'climate',startWithExample?'气候哨兵-牌桌审核.html':'气候哨兵-双击试玩.html');
fs.mkdirSync(path.dirname(out), { recursive: true });
const js=`(()=>{'use strict';
// Discard the static role catalogue and script source from the live document.
document.currentScript.remove();
const data=${JSON.stringify(Object.fromEntries(Object.entries(assets).filter(([k])=>!css.includes(assets[k]))))};
function localArt(p){return data[p]||'';}
const mods={${Object.entries(modules).map(([p,v])=>JSON.stringify(p)+':(exports)=>{'+v+'\n}').join(',\n')}};
const loaded={};
function use(n){if(!loaded[n]){loaded[n]={};mods[n](loaded[n]);}return loaded[n];}
use('${entry}').mountClimate(document.querySelector('main'),${startWithExample});
})();`;
const html='<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover"><meta name="referrer" content="no-referrer"><title>气候哨兵 · 韧性社区</title><style>html,body{margin:0;background:#07131b}'+css+'</style></head><body><main></main><script>'+js.replaceAll('</script','<\\/script')+'</script></body></html>';
fs.writeFileSync(out,html);
console.log('Single file',Object.keys(modules).length,Object.keys(assets).length,fs.statSync(out).size);
