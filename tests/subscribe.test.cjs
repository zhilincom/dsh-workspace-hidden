// 回归测试：WorkspaceSource.subscribe 回调不带参数，插件必须在回调内重新 getSnapshot()
// 才能拿到随后到达的工作区列表（此前的 bug：初始快照为空时，恢复列表为空、会话行不隐藏）。
// 运行: node tests/subscribe.test.cjs
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const code = fs.readFileSync(path.join(ROOT, 'client.js'), 'utf8');

// ---------- fake DOM ----------
const makeRow = (key) => {
  const attrs = { 'data-row-key': key };
  const style = {
    display: '',
    setProperty(name, value) { this[name] = value; },
    removeProperty(name) { this[name] = ''; },
  };
  return {
    getAttribute: (name) => (name in attrs ? attrs[name] : null),
    setAttribute: (name, value) => { attrs[name] = String(value); },
    removeAttribute: (name) => { delete attrs[name]; },
    style,
  };
};

const rows = [makeRow('workspace:c'), makeRow('session:s3'), makeRow('overflow:c')];
const document = {
  body: {},
  querySelectorAll(selector) {
    const prefix = selector.replace(/^\[data-row-key\^="|"\]$/g, '');
    return rows.filter((row) => String(row.getAttribute('data-row-key')).startsWith(prefix));
  },
};

const storageMap = new Map();
const localStorage = {
  getItem: (key) => (storageMap.has(key) ? storageMap.get(key) : null),
  setItem: (key, value) => { storageMap.set(key, String(value)); },
  removeItem: (key) => { storageMap.delete(key); },
  clear: () => storageMap.clear(),
};
storageMap.set('dsh.workspace.hidden.v1', '[]');
storageMap.set('dsh.workspace.view.v5', JSON.stringify({ groupBy: 'workspace' }));

// ---------- fake source：初始快照为空，列表稍后到达 ----------
let liveItems = [];
const sourceListeners = new Set();
const source = {
  getSnapshot: () => ({
    items: liveItems,
    archivedSessionIds: [],
    pinnedSessionIds: [],
    phase: liveItems.length > 0 ? 'ready' : 'pending',
    state: 'idle',
  }),
  subscribe: (listener) => {
    sourceListeners.add(listener);
    return () => sourceListeners.delete(listener);
  },
};

// ---------- fake React ----------
const React = {
  Fragment: 'fragment',
  createElement: () => null,
  useState: (initial) => [initial, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
  useMemo: (factory) => factory(),
  useCallback: (fn) => fn,
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
};

// ---------- fake context ----------
const menuRegistrations = [];
const contextMenus = {
  register(definition) {
    menuRegistrations.push(definition);
    return () => {};
  },
  notify() {},
};

const window = {
  localStorage,
  addEventListener() {},
  removeEventListener() {},
  MutationObserver: class {
    observe() {}
    disconnect() {}
  },
  requestAnimationFrame: (callback) => { callback(); return 1; },
  setTimeout: (callback) => { callback(); return 1; },
  clearTimeout() {},
};

const ctx = {
  // 与真实 DSH 一致：effect 的清理函数保留到插件卸载，不立即执行。
  effect(fn) {
    const disposer = fn();
    return () => { if (typeof disposer === 'function') disposer(); };
  },
  get(name) {
    if (name === 'workspaces') return { list: source };
    if (name === 'contextMenus') return contextMenus;
    return null;
  },
  slots: {
    inject(owner, callback) {
      callback();
    },
    register() {
      return () => {};
    },
  },
};

// ---------- 加载 client.js ----------
const loadCalls = [];
globalThis.window = window;
globalThis.document = document;
globalThis.__loader_require = (name) => {
  if (name === 'react') return React;
  throw new Error('unexpected require: ' + name);
};
window.__ModuleLoader__ = {
  load(definition) {
    loadCalls.push(definition);
  },
};
vm.runInThisContext(code, { filename: 'client.js' });

const plugin = loadCalls[0].factory(globalThis.__loader_require);
plugin.apply(ctx);

assert.strictEqual(menuRegistrations.length, 1);

// 1) 列表尚未到达时隐藏 c：行可以隐藏，但此时无法隐藏会话（旧 bug 的表现）。
const before = menuRegistrations[0].resolve({ workspaceId: 'c', displayTitle: 'C' });
assert.strictEqual(before[0].label, '隐藏工作区');
before[0].run();
assert.strictEqual(rows[0].style.display, 'none', 'c 的工作区行应立即隐藏');
assert.notStrictEqual(rows[1].style.display, 'none', '列表未到达时会话行暂时无法隐藏（预期）');

// 2) 列表随后到达，模型只发出无参失效通知：插件应重新读取快照并隐藏会话行。
liveItems = [{ workspaceId: 'c', path: 'C:\\C', title: 'C', sessionIds: ['s3'] }];
for (const listener of sourceListeners) listener();
assert.strictEqual(rows[1].style.display, 'none', '快照到达后 s3 会话行应隐藏');
assert.strictEqual(rows[2].style.display, 'none', '快照到达后溢出按钮应隐藏');

// 3) 恢复列表同源（hiddenItems 由 items + hidden 计算）：菜单应切换为“取消隐藏工作区”。
const after = menuRegistrations[0].resolve({ workspaceId: 'c', displayTitle: 'C' });
assert.strictEqual(after[0].label, '取消隐藏工作区');

// 4) 恢复后会话行应恢复显示。
const restore = menuRegistrations[0].resolve({ workspaceId: 'c', displayTitle: 'C' })[0];
restore.run();
assert.strictEqual(rows[0].style.display, '', '恢复后工作区行应显示');
assert.strictEqual(rows[1].style.display, '', '恢复后会话行应显示');
assert.strictEqual(rows[2].style.display, '', '恢复后溢出按钮应显示');

console.log('subscribe.test.cjs: 全部断言通过');
