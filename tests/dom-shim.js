// הדמיית DOM לבדיקות ממשק ב-Node: עץ, מחלקות, בוררי CSS נפוצים, אירועים עולים, ורשימות בחירה כמו בדפדפן
'use strict';
const camel = (s) => s.replace(/-([a-z])/g, (_, c) => c.toUpperCase()), kebab = (s) => s.replace(/[A-Z]/g, (c) => '-' + c.toLowerCase());

class ClassList {
  constructor(el) { this.el = el; }
  get list() { return (this.el.getAttribute('class') || '').split(/\s+/).filter(Boolean); }
  write(l) { this.el.setAttribute('class', [...new Set(l)].join(' ')); }
  add(...n) { this.write([...this.list, ...n]); }
  remove(...n) { this.write(this.list.filter((c) => !n.includes(c))); }
  contains(n) { return this.list.includes(n); }
  toggle(n, force) { const on = force === undefined ? !this.contains(n) : !!force; if (on) this.add(n); else this.remove(n); return on; }
}

function matchOne(el, part) {
  const re = /^([a-zA-Z*][\w-]*)|\.([\w-]+)|#([\w-]+)|\[([\w-]+)(?:([*^$]?)="([^"]*)")?\]|:(checked|not\(\[hidden\]\))/g;
  let m, used = 0;
  while ((m = re.exec(part))) {
    used += m[0].length;
    const [, tag, cls, id, attr, op, val, pseudo] = m;
    if (tag && tag !== '*' && el.tagName !== tag.toUpperCase()) return false;
    if (cls && !el.classList.contains(cls)) return false;
    if (id && el.id !== id) return false;
    if (attr) {
      const v = el.getAttribute(attr);
      if (v == null) return false;
      if (val != null && !(op === '*' ? v.includes(val) : op === '^' ? v.startsWith(val) : op === '$' ? v.endsWith(val) : v === val)) return false;
    }
    if (pseudo === 'checked' && !el.checked) return false;
    if (pseudo && pseudo !== 'checked' && el.hidden) return false;
  }
  if (used !== part.length) throw new Error(`dom-shim: בורר לא נתמך: ${part}`);
  return true;
}
function matches(el, selector) {
  return selector.split(',').some((sel) => {
    const parts = sel.trim().replace(/\s*>\s*/g, ' > ').split(/\s+/);
    const walk = (node, i) => {
      if (!matchOne(node, parts[i])) return false;
      if (i === 0) return true;
      if (parts[i - 1] === '>') return !!node.parentNode && !!node.parentNode.tagName && walk(node.parentNode, i - 2);
      for (let p = node.parentNode; p && p.tagName; p = p.parentNode) if (walk(p, i - 1)) return true;
      return false;
    };
    return walk(el, parts.length - 1);
  });
}

class El {
  constructor(tag, doc) {
    this.tagName = tag.toUpperCase(); this.ownerDocument = doc; this.childNodes = []; this.parentNode = null; this.attrs = new Map(); this.listeners = new Map(); this.raw = null;
    this.classList = new ClassList(this); this.disabled = false; this.checked = false; this.selectionStart = 0; this.selectionEnd = 0; this.scrollTop = 0; this.scrollLeft = 0; this.tabIndex = 0;
    this.style = { setProperty(k, v) { this[camel(k)] = v; }, removeProperty(k) { delete this[camel(k)]; }, getPropertyValue(k) { return this[camel(k)] || ''; } };
    const el = this;
    this.dataset = new Proxy({}, {
      get: (_, k) => (typeof k === 'string' ? el.getAttribute('data-' + kebab(k)) ?? undefined : undefined), set: (_, k, v) => { el.setAttribute('data-' + kebab(k), v); return true; },
      has: (_, k) => el.attrs.has('data-' + kebab(k)), deleteProperty: (_, k) => { el.attrs.delete('data-' + kebab(k)); return true; }
    });
  }
  setAttribute(k, v) { this.attrs.set(k, String(v)); if (k === 'value' && this.tagName !== 'OPTION') this.current = String(v); }
  getAttribute(k) { return this.attrs.has(k) ? this.attrs.get(k) : null; }
  hasAttribute(k) { return this.attrs.has(k); }
  removeAttribute(k) { this.attrs.delete(k); }
  toggleAttribute(k, f) { const on = f === undefined ? !this.attrs.has(k) : f; if (on) this.setAttribute(k, ''); else this.removeAttribute(k); return on; }
  // ---- עץ
  get children() { return this.childNodes.filter((c) => c.tagName); }
  get firstChild() { return this.childNodes[0] || null; } get lastChild() { return this.childNodes[this.childNodes.length - 1] || null; }
  get firstElementChild() { return this.children[0] || null; }
  get parentElement() { return this.parentNode && this.parentNode.tagName ? this.parentNode : null; }
  get nextSibling() { const s = this.parentNode ? this.parentNode.childNodes : []; return s[s.indexOf(this) + 1] || null; }
  get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === this.ownerDocument.documentElement; }
  insertBefore(c, ref) {
    if (c.isFragment) { for (const x of c.childNodes.slice()) this.insertBefore(x, ref); return c; }
    if (c.parentNode) c.parentNode.removeChild(c);
    const i = ref ? this.childNodes.indexOf(ref) : this.childNodes.length;
    if (i < 0) throw new Error('insertBefore: not a child');
    this.childNodes.splice(i, 0, c); c.parentNode = this; return c;
  }
  appendChild(c) { return this.insertBefore(c, null); }
  append(...l) { for (const c of l) this.appendChild(typeof c === 'string' ? this.ownerDocument.createTextNode(c) : c); }
  prepend(...l) { const f = this.firstChild; for (const c of l) this.insertBefore(typeof c === 'string' ? this.ownerDocument.createTextNode(c) : c, f); }
  removeChild(c) { const i = this.childNodes.indexOf(c); if (i < 0) throw new Error('removeChild: not a child'); this.childNodes.splice(i, 1); c.parentNode = null; return c; }
  replaceChild(a, b) { this.insertBefore(a, b); this.removeChild(b); return b; }
  replaceChildren(...l) { for (const c of this.childNodes.slice()) this.removeChild(c); this.append(...l); }
  remove() { if (this.parentNode) this.parentNode.removeChild(this); }
  after(...l) { const n = this.nextSibling; for (const c of l) this.parentNode.insertBefore(c, n); }
  before(...l) { for (const c of l) this.parentNode.insertBefore(c, this); }
  contains(n) { for (let x = n; x; x = x.parentNode) if (x === this) return true; return false; }
  cloneNode(deep) { const c = new El(this.tagName, this.ownerDocument); for (const [k, v] of this.attrs) c.attrs.set(k, v); if (deep) for (const x of this.childNodes) c.appendChild(x.cloneNode(true)); return c; }
  // ---- תוכן
  get textContent() { return this.childNodes.map((c) => c.textContent).join(''); }
  set textContent(v) { this.replaceChildren(); if (v !== '' && v != null) this.appendChild(this.ownerDocument.createTextNode(String(v))); }
  get innerHTML() { return this.raw || ''; } set innerHTML(v) { this.replaceChildren(); this.raw = v; }
  // ---- תכונות שמשתקפות במאפיינים
  get id() { return this.getAttribute('id') || ''; } set id(v) { this.setAttribute('id', v); }
  get className() { return this.getAttribute('class') || ''; } set className(v) { this.setAttribute('class', v); }
  get hidden() { return this.attrs.has('hidden'); } set hidden(v) { this.toggleAttribute('hidden', !!v); }
  get type() { return this.getAttribute('type') || (this.tagName === 'INPUT' ? 'text' : ''); } set type(v) { this.setAttribute('type', v); }
  get htmlFor() { return this.getAttribute('for') || ''; } set htmlFor(v) { this.setAttribute('for', v); }
  get name() { return this.getAttribute('name') || ''; } set name(v) { this.setAttribute('name', v); }
  get title() { return this.getAttribute('title') || ''; } set title(v) { this.setAttribute('title', v); }
  get options() { return this.querySelectorAll('option'); }
  get selectedIndex() { return this.tagName === 'SELECT' ? (this.picked === undefined ? (this.options.length ? 0 : -1) : this.options.indexOf(this.picked)) : undefined; }
  get value() {
    if (this.tagName === 'OPTION') return this.attrs.has('value') ? this.getAttribute('value') : this.textContent;
    if (this.tagName === 'SELECT') { const o = this.options[this.selectedIndex]; return o ? o.value : ''; }
    return this.current === undefined ? '' : this.current;
  }
  set value(v) {
    if (this.tagName === 'OPTION') { this.setAttribute('value', v); return; }
    if (this.tagName === 'SELECT') { this.picked = this.options.find((o) => o.value === String(v)) || null; return; }
    this.current = v == null ? '' : String(v);
  }
  // ---- אירועים ופעולות
  addEventListener(t, f) { if (!this.listeners.has(t)) this.listeners.set(t, []); this.listeners.get(t).push(f); }
  removeEventListener(t, f) { const l = this.listeners.get(t) || [], i = l.indexOf(f); if (i >= 0) l.splice(i, 1); }
  dispatchEvent(ev) {
    const e = { bubbles: true, preventDefault() { this.defaultPrevented = true; }, stopPropagation() { this.stopped = true; }, stopImmediatePropagation() { this.stopped = true; }, ...ev, target: this };
    for (let n = this; n && !e.stopped; n = n.parentNode) { e.currentTarget = n; for (const f of ((n.listeners && n.listeners.get(e.type)) || []).slice()) f.call(n, e); if (!e.bubbles) break; }
    return !e.defaultPrevented;
  }
  click() { if (!this.disabled) this.dispatchEvent({ type: 'click' }); }
  focus() { this.ownerDocument.activeElement = this; } blur() {} select() {} scrollIntoView() { this.scrolledTo = true; } scrollTo() {} setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
  matches(s) { return matches(this, s); }
  closest(s) { for (let n = this; n && n.tagName; n = n.parentNode) if (matches(n, s)) return n; return null; }
  querySelectorAll(s) { const out = []; const walk = (n) => { for (const c of n.childNodes) if (c.tagName) { if (matches(c, s)) out.push(c); walk(c); } }; walk(this); return out; }
  querySelector(s) { return this.querySelectorAll(s)[0] || null; }
}

function createDocument() {
  const doc = {
    activeElement: null, listeners: new Map(),
    createElement: (t) => new El(t, doc), createElementNS: (_, t) => new El(t, doc),
    createTextNode: (t) => ({ nodeType: 3, data: String(t), parentNode: null, get textContent() { return this.data; }, set textContent(v) { this.data = String(v); }, cloneNode() { return doc.createTextNode(this.data); } }),
    createDocumentFragment: () => { const f = new El('fragment', doc); f.isFragment = true; return f; },
    addEventListener: El.prototype.addEventListener, removeEventListener: El.prototype.removeEventListener,
    querySelector: (s) => doc.documentElement.querySelector(s), querySelectorAll: (s) => doc.documentElement.querySelectorAll(s), getElementById: (id) => doc.querySelector('#' + id)
  };
  doc.documentElement = new El('html', doc); doc.body = new El('body', doc); doc.documentElement.appendChild(doc.body);
  return doc;
}
/** שינוי כמו של משתמש: ערך חדש בפקד ואירוע change. */
function change(el, v) {
  if (el.type === 'checkbox') el.checked = v;
  else if (el.type === 'radio') { for (const r of el.ownerDocument.querySelectorAll('input')) if (r.type === 'radio' && r.name === el.name) r.checked = r === el; }
  else el.value = v;
  el.dispatchEvent({ type: 'change' });
}
/** localStorage בזיכרון. full=true: כל כתיבה נכשלת. */
function createStorage() { const m = new Map(); return { m, full: false, getItem: (k) => (m.has(k) ? m.get(k) : null), setItem(k, v) { if (this.full) throw new Error('QuotaExceededError'); m.set(k, String(v)); }, removeItem: (k) => m.delete(k) }; }

module.exports = { createDocument, change, createStorage };
