const fs = require('node:fs');
const vm = require('node:vm');
const assert = require('node:assert/strict');
const html = fs.readFileSync('index.html', 'utf8');
const base = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const scenario = fs.readFileSync('scenario.js', 'utf8');
const storage = new Map();
function launch(failWrites = false) {
  const elements = new Map();
  function node() {
    return {
      _value: '', _html: '', textContent: '', hidden: false, checked: false,
      scrollTop: 0, scrollLeft: 0, dataset: {}, listeners: {},
      get value() { return this._value; },
      set value(v) { this._value = String(v); },
      get innerHTML() { return this._html; },
      set innerHTML(v) {
        this._html = v;
        if (v.includes('<option')) this._value = [...v.matchAll(/<option value="([^"]*)"/g)][0]?.[1] || '';
      },
      get options() { return [...this._html.matchAll(/<option value="([^"]*)"/g)].map(m => ({value: m[1]})); },
      addEventListener(type, listener) { this.listeners[type] = listener; },
      setAttribute(k, v) { this[k] = v; }, removeAttribute(k) { delete this[k]; },
      reportValidity() { return true; }, showModal() { this.open = true; },
      close() { this.open = false; }, insertBefore() {},
      querySelector(s) { return get(s); }
    };
  }
  function get(id) { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); }
  const context = vm.createContext({
    console, Intl, Date, assert,
    document: {getElementById: get, querySelector: get, querySelectorAll: () => [], createElement: node},
    localStorage: {
      getItem: k => storage.get(k) || null,
      setItem: (k, v) => { if (failWrites) throw Error('Storage unavailable'); storage.set(k, v); }
    }
  });
  vm.runInContext(base, context);
  vm.runInContext('const originalCalculator = calcCondition;', context);
  vm.runInContext(scenario, context);
  return context;
}
