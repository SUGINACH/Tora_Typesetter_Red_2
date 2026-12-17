// טעינת המנוע כמו run.js של הערכה, לשימוש חוזר בבדיקות.
// H.typeset(text, settings, env) מודד בטבלה. עם {'measure-impl':'shaped'} ב-over המדידה היא של HarfBuzz, כמו בתוכנה עצמה,
// ואז יש להעביר את H.env: H.typeset(text, {...H.settings, ...}, H.env)
const fs=require('fs'),path=require('path');
async function shapingRuntime(APP,R){
 const dir=path.resolve(APP,'ui/public/assets/shaping-runtime'),base='https://runtime.local/shaping-runtime/';
 const disk=u=>{const s=String(u);return s.startsWith(base)?path.join(dir,decodeURIComponent(s.slice(base.length))):null;};
 return R('typography/production-typography-runtime').loadProductionTypographyRuntime({baseUrl:base,
  fetchImpl:async u=>{const p=disk(u);if(!p||!fs.existsSync(p))return{ok:false,status:404};const b=fs.readFileSync(p);return{ok:true,status:200,arrayBuffer:async()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};},
  importModule:async u=>{const p=disk(u);if(!p||!fs.existsSync(p))throw new Error('runtime asset not found: '+u);return import(require('url').pathToFileURL(p).href);}});
}
module.exports=async function(APP,R2,over={}){
 const R=p=>require(path.resolve(APP,'engine',p));
 const reg=R('core/settings-registry'),fr=R('typography/font-resolver');
 const A=path.resolve(APP,'ui/public/assets/imud'),J=f=>JSON.parse(fs.readFileSync(path.join(A,f),'utf8'));
 const FD=path.join(R2,'red-build/ui/assets/imud/fonts');
 const cat=new Map(J('imud-fonts.json').map(e=>[e.family,e.file]));for(const e of J('fonts-extended.json'))if(!cat.has(e.family))cat.set(e.family,e.file);
 const defs=reg.getSettingDefs();const imp=R('core/legacy-settings-map').importImudSettings(J('default_settings.json'),new Set(defs.map(d=>d.id)),{availableFonts:new Set(cat.keys())});
 const settings={...reg.getDefaultSettings(),...imp.settings,'measure-impl':'table',...over};
 for(const v of new Set(Object.values(settings)))if(typeof v==='string'&&cat.has(v)){const p=path.join(FD,cat.get(v));if(/\.ttf$/i.test(p)&&fs.existsSync(p))fr.registerFont(v,new Uint8Array(fs.readFileSync(p)),{source:'manual'});}
 for(const f of['FrankReal','DavidLibre-Bold'])fr.registerFont(f,new Uint8Array(fs.readFileSync(path.join(FD,f==='FrankReal'?'FrankReal-Bold.ttf':'DavidLibre-Bold.ttf'))),{source:'manual'});
 const env=settings['measure-impl']==='shaped'?{typographyRuntime:await shapingRuntime(APP,R),noRecommendations:true}:{};
 return {settings,typeset:R('core/pipeline').typeset,R,env};
};
