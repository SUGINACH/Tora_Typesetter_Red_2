// ui/precise/recovery.js — הספר שהיה פתוח נשמר בצד, וחוזר בפתיחה הבאה (במעטפת)
'use strict';

const FILE = 'recovery.zip';
const EVERY_MS = 15000;

/**
 * @param {{readData, writeData, removeData}} store
 * @param {{getState:()=>{text:string, stamp:string}, isBusy:()=>boolean, buildZip:()=>Promise<Uint8Array>, isSample:(text:string)=>boolean,
 *   onError?:(e:Error)=>void, schedule?:(fn:()=>void, ms:number)=>void}} o stamp משתנה כשההגדרות או התמונות משתנות
 */
function createRecovery(store, o) {
  let savedText = null, savedStamp = null, running = false, failed = false;
  async function tick() {
    if (running || o.isBusy()) return false;
    const { text, stamp } = o.getState();
    if (text === savedText && stamp === savedStamp) return false;
    running = true;
    try {
      if (!text.trim() || o.isSample(text)) await store.removeData(FILE);
      else await store.writeData(FILE, await o.buildZip());
      savedText = text; savedStamp = stamp; failed = false;
      return true;
    } catch (e) {
      if (!failed && o.onError) o.onError(e); // פעם אחת, לא כל 15 שניות
      failed = true;
      return false;
    } finally { running = false; }
  }
  return {
    tick,
    start() { (o.schedule || setInterval)(tick, EVERY_MS); },
    /** @returns {Promise<Uint8Array|null>} */
    async load() {
      const b = new Uint8Array(await store.readData(FILE));
      return b.length ? b : null;
    }
  };
}

module.exports = { createRecovery };
