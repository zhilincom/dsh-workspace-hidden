// 在 Node 中模拟 DSH 客户端环境，验证 client.js 的加载与隐藏逻辑（不接触真实页面）。
// 运行: node tests/logic.test.cjs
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

const rows = [
  makeRow('workspace:a'),
  makeRow('workspace:a2'),
  makeRow('workspace:c'),
  makeRow('session:s1'),
  makeRow('session:s2'),
  makeRow('session:s3'),
  makeRow('overflow:a2'),
  makeRow('overflow:c'),
];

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

const windowListeners = new Map();
const window = {
  localStorage,
  addEventListener: (name, fn) => { windowListeners.set(name, fn); },
  removeEventListener: (name) => { windowListeners.delete(name); },
  MutationObserver: class {
    observe() {}
    disconnect() {}
  },
  requestAnimationFrame: (callback) => { callback(); return 1; },
  setTimeout: (callback) => { callback(); return 1; },
  clearTimeout() {},
};

// ---------- fake React ----------
const React = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  Fragment: 'fragment',
  useState: (initial) => [initial, () => {}],
  useEffect: () => {},
  useRef: () => ({ current: null }),
  useMemo: (factory) => factory(),
  useCallback: (fn) => fn,
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
};

// ---------- fake workspaces / contextMenus / slots / ctx ----------
const items = [
  { workspaceId: 'a', path: 'C:\\A', title: 'A', sessionIds: ['s1'] },
  { workspaceId: 'a2', path: 'C:\\A\\b', title: 'A / b', sessionIds: ['s2'] },
  { workspaceId: 'c', path: 'C:\\C', title: 'C', sessionIds: ['s3'] },
];

const sourceListeners = new Set();
const workspacesSource = {
  getSnapshot: () => ({
    items,
    archivedSessionIds: [],
    pinnedSessionIds: [],
    phase: 'ready',
    state: 'connected',
  }),
  subscribe: (listener) => {
    sourceListeners.add(listener);
    return () => sourceListeners.delete(listener);
  },
};

const records = [];
const notified = [];
const menuRegistrations = [];

const contextMenus = {
  register(definition) {
    menuRegistrations.push(definition);
    return () => {};
  },
  notify(text, success, action) {
    notified.push({ text, success, action });
  },
};

const ctx = {
  effect(fn, label) {
    records.push({ kind: 'effect', label });
    const disposer = fn();
    if (typeof disposer === 'function') disposer();
    return () => {};
  },
  get(name) {
    if (name === 'workspaces') return { list: workspacesSource };
    if (name === 'contextMenus') return contextMenus;
    return null;
  },
  slots: {
    inject(owner, callback) {
      records.push({ kind: 'inject', owner });
      const result = callback();
      records.push({ kind: 'injected-result', owner, result });
    },
    register(definition) {
      records.push({ kind: 'register', definition });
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
// window 上的 require 由 factory 参数传入
vm.runInThisContext(code, { filename: 'client.js' });

assert.strictEqual(loadCalls.length, 1, '应只加载一个插件定义');
const definition = loadCalls[0];
assert.strictEqual(definition.id, 'dsh-workspace-hidden');
const plugin = definition.factory(globalThis.__loader_require);
assert.deepStrictEqual(plugin.inject, ['slots', 'contextMenus', 'workspaces']);

// ---------- 执行 apply ----------
storageMap.set('dsh.workspace.hidden.v1', JSON.stringify(['a']));
storageMap.set('dsh.workspace.view.v5', JSON.stringify({ groupBy: 'workspace-tree' }));

plugin.apply(ctx);

// 注册检查
const registerDefs = records.filter((r) => r.kind === 'register').map((r) => r.definition);
const names = registerDefs.map((d) => d.name);
for (const expected of ['contextMenu.icon', 'sidebar.footer.action', 'shell.overlay']) {
  assert.ok(names.includes(expected), '缺少插槽注册: ' + expected);
}
assert.strictEqual(menuRegistrations.length, 1, '应注册一个工作区右键菜单');
assert.strictEqual(menuRegistrations[0].id, 'workspace.hide');
assert.strictEqual(menuRegistrations[0].target, 'workspace');
assert.strictEqual(menuRegistrations[0].order, 200);

// 树形视图：a 及其后代 a2、会话 s1/s2 隐藏
assert.strictEqual(rows[0].style.display, 'none', 'a 应隐藏');
assert.strictEqual(rows[1].style.display, 'none', 'a2 应连带隐藏');
assert.strictEqual(rows[2].style.display, '', 'c 不应隐藏');
assert.strictEqual(rows[3].style.display, 'none', 's1 应隐藏');
assert.strictEqual(rows[4].style.display, 'none', 's2 应连带隐藏');
assert.strictEqual(rows[5].style.display, '', 's3 不应隐藏');
assert.strictEqual(rows[6].style.display, 'none', 'a2 的溢出按钮应连带隐藏');
assert.strictEqual(rows[7].style.display, '', 'c 的溢出按钮不应隐藏');

// 菜单：a 已隐藏 → 显示“取消隐藏工作区”
const resolveA = menuRegistrations[0].resolve({ workspaceId: 'a', displayTitle: 'A' });
assert.strictEqual(resolveA[0].label, '取消隐藏工作区');
resolveA[0].run();
assert.ok(!JSON.parse(storageMap.get('dsh.workspace.hidden.v1')).includes('a'), '恢复后 localStorage 应移除 a');
assert.strictEqual(rows[0].style.display, '', '恢复后 a 应显示');
assert.strictEqual(rows[1].style.display, '', '恢复后 a2 应显示');

// 菜单：隐藏 c，验证通知与撤销
const resolveC = menuRegistrations[0].resolve({ workspaceId: 'c', displayTitle: 'C' });
assert.strictEqual(resolveC[0].label, '隐藏工作区');
resolveC[0].run();
assert.ok(JSON.parse(storageMap.get('dsh.workspace.hidden.v1')).includes('c'), '隐藏后 localStorage 应包含 c');
assert.strictEqual(rows[2].style.display, 'none', '隐藏后 c 应隐藏');
const lastNotify = notified[notified.length - 1];
assert.ok(lastNotify.text.includes('已隐藏工作区'), '应发送隐藏通知');
assert.ok(lastNotify.action && lastNotify.action.label === '撤销', '通知应带撤销动作');
lastNotify.action.run();
assert.strictEqual(rows[2].style.display, '', '撤销后 c 应显示');

// 非树形视图：隐藏 a 后 a2 不连带
storageMap.set('dsh.workspace.view.v5', JSON.stringify({ groupBy: 'workspace' }));
const resolveAHide = menuRegistrations[0].resolve({ workspaceId: 'a', displayTitle: 'A' });
resolveAHide[0].run();
assert.strictEqual(rows[0].style.display, 'none', '非树形视图 a 应隐藏');
assert.strictEqual(rows[1].style.display, '', '非树形视图 a2 不应连带隐藏');
assert.strictEqual(rows[3].style.display, 'none', 'a 的会话 s1 应隐藏');
assert.strictEqual(rows[4].style.display, '', 'a2 的会话 s2 不应隐藏');

// 视图状态格式兼容（{state:{groupBy}}）
storageMap.set('dsh.workspace.view.v5', JSON.stringify({ state: { groupBy: 'workspace-tree' } }));
resolveAHide[0].run === undefined;
const resolveA2 = menuRegistrations[0].resolve({ workspaceId: 'a2', displayTitle: 'A / b' });
resolveA2[0].run();
assert.strictEqual(rows[1].style.display, 'none', 'state 包裹格式下树形连带生效');

console.log('logic.test.cjs: 全部断言通过');
