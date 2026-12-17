// טעינת המנוע כמו run.js של הערכה, לשימוש חוזר בבדיקות
const fs=require('fs'),path=require('path');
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
 return {settings,typeset:R('core/pipeline').typeset,R};
};
