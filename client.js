/**
 * dsh-workspace-hidden 的客户端半（Web 平台）。
 *
 * 职责：
 * 1. 右键工作区 → “隐藏工作区 / 取消隐藏工作区”；
 * 2. 按隐藏集合在侧栏 DOM 上隐藏对应的工作区行（树形视图连带隐藏子孙，
 *    同时也隐藏其会话行与溢出按钮行）；
 * 3. 侧栏脚部小按钮 + 弹窗提供“恢复 / 全部恢复”入口；
 * 4. 隐藏集合存本机浏览器 localStorage，可跨刷新保留。
 *
 * 本插件不改工作区注册表、不删除任何工作区或会话，只做显示层处理。
 */
window.__ModuleLoader__.load({
  id: 'dsh-workspace-hidden',
  factory(require) {
    const React = require('react');
    const h = React.createElement;

    const STORAGE_KEY = 'dsh.workspace.hidden.v1';
    const VIEW_STORAGE_KEY = 'dsh.workspace.view.v5';
    const HIDDEN_ATTR = 'data-dsh-workspace-hidden';
    const PREV_DISPLAY_ATTR = 'data-dsh-workspace-hidden-prev-display';

    const ROW_PREFIX_WORKSPACE = 'workspace:';
    const ROW_PREFIX_SESSION = 'session:';
    const ROW_PREFIX_OVERFLOW = 'overflow:';

    // ---------- 基础工具 ----------

    const normalizePath = (value) => {
      let path = String(value == null ? '' : value).replace(/\\/g, '/');
      path = path.replace(/\/+$/, '');
      if (/^[A-Za-z]:$/.test(path)) path += '/';
      return path.replace(/^([A-Za-z]):/, (_, letter) => letter.toLowerCase() + ':');
    };

    const loadHiddenRoots = () => {
      try {
        const raw = window.localStorage.getItem(STORAGE_KEY);
        if (!raw) return [];
        const parsed = JSON.parse(raw);
        return Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string' && id.length > 0) : [];
      } catch (error) {
        return [];
      }
    };

    const saveHiddenRoots = (ids) => {
      try {
        window.localStorage.setItem(STORAGE_KEY, JSON.stringify(ids));
      } catch (error) {
        // 存储不可用时只保留内存状态，不阻断隐藏功能。
      }
    };

    const readGroupBy = () => {
      try {
        const raw = window.localStorage.getItem(VIEW_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        const state = parsed && typeof parsed === 'object' && parsed.state ? parsed.state : parsed;
        return state && typeof state.groupBy === 'string' ? state.groupBy : null;
      } catch (error) {
        return null;
      }
    };

    // ---------- 隐藏集合与工作区快照 ----------

    const createHiddenStore = () => {
      const listeners = new Set();
      const hidden = new Set(loadHiddenRoots());
      const state = { hidden, items: [], byId: new Map() };
      let snapshot = null;

      const rebuild = () => {
        snapshot = {
          hidden: new Set(state.hidden),
          items: state.items,
          byId: state.byId,
          hiddenItems: state.items.filter((workspace) => workspace && state.hidden.has(workspace.workspaceId))
        };
        return snapshot;
      };

      const emit = () => {
        rebuild();
        listeners.forEach((listener) => {
          try {
            listener();
          } catch (error) {
            // 单个订阅者异常不应影响其它订阅者。
          }
        });
      };

      rebuild();

      return {
        subscribe(listener) {
          listeners.add(listener);
          return () => {
            listeners.delete(listener);
          };
        },
        getSnapshot() {
          return snapshot;
        },
        get hidden() {
          return state.hidden;
        },
        get items() {
          return state.items;
        },
        get byId() {
          return state.byId;
        },
        setItems(items) {
          state.items = Array.isArray(items) ? items : [];
          const byId = new Map();
          for (const workspace of state.items) {
            if (workspace && typeof workspace.workspaceId === 'string') byId.set(workspace.workspaceId, workspace);
          }
          state.byId = byId;
          emit();
        },
        setHidden(ids) {
          state.hidden.clear();
          for (const id of ids) state.hidden.add(id);
          saveHiddenRoots(Array.from(state.hidden));
          emit();
        },
        add(id) {
          if (state.hidden.has(id)) return;
          state.hidden.add(id);
          saveHiddenRoots(Array.from(state.hidden));
          emit();
        },
        remove(id) {
          if (!state.hidden.delete(id)) return;
          saveHiddenRoots(Array.from(state.hidden));
          emit();
        },
        clear() {
          if (state.hidden.size === 0) return;
          state.hidden.clear();
          saveHiddenRoots([]);
          emit();
        }
      };
    };

    // ---------- 侧栏脚部按钮与恢复弹窗共用的控制器 ----------

    const controller = {
      store: null,
      panel: { open: false, listeners: new Set() },
      hide() {},
      restore() {},
      restoreAll() {},
      openPanel() {},
      closePanel() {}
    };

    const subscribePanel = (listener) => {
      controller.panel.listeners.add(listener);
      return () => {
        controller.panel.listeners.delete(listener);
      };
    };

    const getPanelSnapshot = () => controller.panel.open;

    const setPanelOpen = (value) => {
      if (controller.panel.open === value) return;
      controller.panel.open = value;
      controller.panel.listeners.forEach((listener) => {
        try {
          listener();
        } catch (error) {
          // 忽略单个订阅者异常。
        }
      });
    };

    // ---------- 组件 ----------

    const EyeOffIcon = (props) => {
      const size = (props && props.size) || 16;
      return h(
        'svg',
        {
          width: size,
          height: size,
          viewBox: '0 0 24 24',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 2,
          strokeLinecap: 'round',
          strokeLinejoin: 'round',
          'aria-hidden': 'true'
        },
        h('path', { d: 'M9.88 9.88a3 3 0 1 0 4.24 4.24' }),
        h('path', { d: 'M10.73 5.08A10.43 10.43 0 0 1 12 5c7 0 11 8 11 8a13.16 13.16 0 0 1-1.67 2.68' }),
        h('path', { d: 'M6.61 6.61A13.526 13.526 0 0 0 1 12s4 8 11 8a9.74 9.74 0 0 0 5.39-1.61' }),
        h('line', { x1: '2', y1: '2', x2: '22', y2: '22' })
      );
    };

    const overlayStyle = {
      position: 'fixed',
      inset: 0,
      zIndex: 1000,
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(0, 0, 0, 0.32)'
    };

    const panelStyle = {
      boxSizing: 'border-box',
      width: '460px',
      maxWidth: 'calc(100vw - 48px)',
      maxHeight: '72vh',
      display: 'flex',
      flexDirection: 'column',
      padding: '18px 20px',
      borderRadius: '12px',
      background: 'var(--dsw-alias-bg-elevated, #ffffff)',
      color: 'var(--dsw-alias-text-primary, #1f2329)',
      boxShadow: '0 16px 48px rgba(0, 0, 0, 0.28)'
    };

    const listStyle = {
      listStyle: 'none',
      margin: '12px 0 0',
      padding: 0,
      overflowY: 'auto',
      flex: '1 1 auto',
      minHeight: 0
    };

    const listItemStyle = {
      display: 'flex',
      alignItems: 'center',
      gap: '12px',
      padding: '9px 0',
      borderBottom: '1px solid var(--dsw-alias-border-subtle, rgba(127, 127, 127, 0.2))'
    };

    const buttonStyle = {
      flex: 'none',
      height: '28px',
      padding: '0 12px',
      fontSize: '12px',
      borderRadius: '6px',
      border: '1px solid var(--dsw-alias-border-base, rgba(127, 127, 127, 0.35))',
      background: 'transparent',
      color: 'var(--dsw-alias-text-primary, #1f2329)',
      cursor: 'pointer'
    };

    const FooterButton = (props) => {
      const store = controller.store;
      const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot);
      const hiddenCount = snapshot.hidden.size;
      const wide = Boolean(props && props.wide);
      return h(
        'button',
        {
          type: 'button',
          className: 'dsh-workspace-hidden-footer-button',
          title: hiddenCount > 0 ? '隐藏的工作区：' + hiddenCount + ' 个（点击管理）' : '管理隐藏的工作区',
          'aria-label': '管理隐藏的工作区',
          onClick: () => controller.openPanel(),
          style: {
            position: 'relative',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            width: wide ? '100%' : '28px',
            minWidth: '28px',
            height: '28px',
            marginTop: '4px',
            padding: 0,
            border: 'none',
            borderRadius: '6px',
            background: 'transparent',
            color: 'var(--dsw-alias-text-secondary, #8a8f98)',
            cursor: 'pointer'
          }
        },
        h(EyeOffIcon, { size: 16 }),
        hiddenCount > 0
          ? h('span', {
              style: {
                position: 'absolute',
                top: '5px',
                right: '6px',
                width: '6px',
                height: '6px',
                borderRadius: '50%',
                background: 'var(--dsw-alias-state-warning, #e6a23c)'
              }
            })
          : null
      );
    };

    const HiddenPanel = () => {
      const store = controller.store;
      const snapshot = React.useSyncExternalStore(store.subscribe, store.getSnapshot);
      const open = React.useSyncExternalStore(subscribePanel, getPanelSnapshot);

      React.useEffect(() => {
        if (!open) return undefined;
        const onKeyDown = (event) => {
          if (event.key === 'Escape') controller.closePanel();
        };
        window.addEventListener('keydown', onKeyDown);
        return () => window.removeEventListener('keydown', onKeyDown);
      }, [open]);

      if (!open) return null;

      const hiddenItems = snapshot.hiddenItems;
      return h(
        'div',
        {
          style: overlayStyle,
          onMouseDown: (event) => {
            if (event.target === event.currentTarget) controller.closePanel();
          }
        },
        h(
          'div',
          { style: panelStyle, role: 'dialog', 'aria-modal': 'true', 'aria-label': '隐藏的工作区' },
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' } },
            h(
              'h2',
              { style: { margin: 0, fontSize: '16px', fontWeight: 600, color: 'var(--dsw-alias-text-primary, #1f2329)' } },
              '隐藏的工作区'
            ),
            h(
              'button',
              {
                type: 'button',
                onClick: () => controller.closePanel(),
                style: { ...buttonStyle, padding: '0 8px', border: 'none', fontSize: '16px', lineHeight: '28px' },
                'aria-label': '关闭'
              },
              '×'
            )
          ),
          h(
            'div',
            { style: { marginTop: '6px', fontSize: '12px', color: 'var(--dsw-alias-text-secondary, #8a8f98)' } },
            '隐藏只影响侧栏显示；工作区、会话与文件都不会被删除。'
          ),
          hiddenItems.length === 0
            ? h(
                'div',
                {
                  style: {
                    padding: '24px 0',
                    textAlign: 'center',
                    color: 'var(--dsw-alias-text-secondary, #8a8f98)',
                    fontSize: '13px'
                  }
                },
                '暂无隐藏的工作区。右键工作区即可隐藏。'
              )
            : h(
                'ul',
                { style: listStyle },
                hiddenItems.map((workspace) =>
                  h(
                    'li',
                    { key: workspace.workspaceId, style: listItemStyle },
                    h(
                      'div',
                      { style: { flex: 1, minWidth: 0 } },
                      h(
                        'div',
                        {
                          style: {
                            fontSize: '13px',
                            fontWeight: 500,
                            color: 'var(--dsw-alias-text-primary, #1f2329)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }
                        },
                        workspace.title || workspace.workspaceId
                      ),
                      h(
                        'div',
                        {
                          style: {
                            fontSize: '12px',
                            color: 'var(--dsw-alias-text-secondary, #8a8f98)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap'
                          }
                        },
                        workspace.path || ''
                      )
                    ),
                    h(
                      'button',
                      { type: 'button', onClick: () => controller.restore(workspace.workspaceId), style: buttonStyle },
                      '恢复'
                    )
                  )
                )
              ),
          h(
            'div',
            { style: { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', marginTop: '14px' } },
            h(
              'button',
              {
                type: 'button',
                onClick: () => controller.restoreAll(),
                disabled: hiddenItems.length === 0,
                style: { ...buttonStyle, opacity: hiddenItems.length === 0 ? 0.5 : 1 }
              },
              '全部恢复'
            ),
            h(
              'button',
              { type: 'button', onClick: () => controller.closePanel(), style: buttonStyle },
              '关闭'
            )
          )
        )
      );
    };

    // ---------- 插件主体 ----------

    const apply = (ctx) => {
      const store = createHiddenStore();
      controller.store = store;

      // 工作区列表：服务可能稍晚就绪，这里做有限次重试。
      let detachSource = null;

      const attachSource = (list) => {
        if (!list || detachSource) return;
        const sync = (snapshot) => {
          if (snapshot && Array.isArray(snapshot.items)) store.setItems(snapshot.items);
        };
        try {
          sync(typeof list.getSnapshot === 'function' ? list.getSnapshot() : null);
        } catch (error) {
          console.warn('[dsh-workspace-hidden] 读取工作区快照失败', error);
        }
        try {
          // WorkspaceSource.subscribe 的回调不带参数（仅通知失效），必须回调内重新读快照。
          detachSource = typeof list.subscribe === 'function'
            ? list.subscribe(() => {
                let latest = null;
                try {
                  latest = typeof list.getSnapshot === 'function' ? list.getSnapshot() : null;
                } catch (error) {
                  return;
                }
                sync(latest);
              })
            : null;
        } catch (error) {
          console.warn('[dsh-workspace-hidden] 订阅工作区变更失败', error);
          detachSource = null;
        }
      };

      const tryAttachSource = () => {
        if (detachSource) return true;
        let service = null;
        try {
          service = ctx.get('workspaces');
        } catch (error) {
          service = null;
        }
        const list = service && service.list;
        if (!list) return false;
        attachSource(list);
        return Boolean(detachSource);
      };

      ctx.effect(() => {
        let retryTimer = 0;
        let attempts = 0;
        const attempt = () => {
          if (detachSource) return;
          if (tryAttachSource()) return;
          attempts += 1;
          if (attempts < 50) retryTimer = window.setTimeout(attempt, 250);
        };
        attempt();
        return () => {
          if (retryTimer) window.clearTimeout(retryTimer);
        };
      }, '工作区列表接入');

      // ---------- 侧栏 DOM 隐藏 ----------

      const buildParentMap = (items) => {
        const parentOf = new Map();
        const idsByPath = new Map();
        for (const workspace of items) {
          if (!workspace || typeof workspace.path !== 'string' || typeof workspace.workspaceId !== 'string') continue;
          idsByPath.set(normalizePath(workspace.path), workspace.workspaceId);
        }
        for (const workspace of items) {
          if (!workspace || typeof workspace.path !== 'string' || typeof workspace.workspaceId !== 'string') continue;
          const own = normalizePath(workspace.path);
          let bestId = null;
          let bestLength = -1;
          for (const [candidatePath, candidateId] of idsByPath) {
            if (candidatePath === own) continue;
            const prefix = candidatePath.endsWith('/') ? candidatePath : candidatePath + '/';
            if (!own.startsWith(prefix)) continue;
            if (candidatePath.length > bestLength) {
              bestLength = candidatePath.length;
              bestId = candidateId;
            }
          }
          if (bestId !== null) parentOf.set(workspace.workspaceId, bestId);
        }
        return parentOf;
      };

      const computeHiddenState = () => {
        const items = store.items;
        const groupBy = readGroupBy();
        // 只有明确处于扁平/分组视图时才不连带；读取不到时按树形处理（保守连带后代）。
        const treeMode = groupBy !== 'workspace' && groupBy !== 'flat';
        const hiddenIds = new Set(store.hidden);
        if (treeMode) {
          const parentOf = buildParentMap(items);
          let changed = true;
          while (changed) {
            changed = false;
            for (const [childId, parentId] of parentOf) {
              if (hiddenIds.has(childId) || !hiddenIds.has(parentId)) continue;
              hiddenIds.add(childId);
              changed = true;
            }
          }
        }
        const hiddenSessions = new Set();
        for (const workspace of items) {
          if (!workspace || !hiddenIds.has(workspace.workspaceId)) continue;
          if (!Array.isArray(workspace.sessionIds)) continue;
          for (const sessionId of workspace.sessionIds) {
            if (typeof sessionId === 'string') hiddenSessions.add(sessionId);
          }
        }
        return { hiddenIds, hiddenSessions };
      };

      const applyRowVisibility = (row, shouldHide) => {
        if (shouldHide) {
          if (row.getAttribute(HIDDEN_ATTR) !== '1') {
            row.setAttribute(HIDDEN_ATTR, '1');
            row.setAttribute(PREV_DISPLAY_ATTR, row.style.display || '');
          }
          if (row.style.display !== 'none') row.style.display = 'none';
          return;
        }
        if (row.getAttribute(HIDDEN_ATTR) !== '1') return;
        row.removeAttribute(HIDDEN_ATTR);
        const previous = row.getAttribute(PREV_DISPLAY_ATTR) || '';
        row.removeAttribute(PREV_DISPLAY_ATTR);
        if (previous) row.style.display = previous;
        else row.style.removeProperty('display');
      };

      const applyDom = () => {
        if (typeof document === 'undefined' || !document.querySelectorAll) return;
        const { hiddenIds, hiddenSessions } = computeHiddenState();

        document.querySelectorAll('[data-row-key^="workspace:"]').forEach((row) => {
          const key = row.getAttribute('data-row-key') || '';
          applyRowVisibility(row, hiddenIds.has(key.slice(ROW_PREFIX_WORKSPACE.length)));
        });

        document.querySelectorAll('[data-row-key^="session:"]').forEach((row) => {
          const key = row.getAttribute('data-row-key') || '';
          applyRowVisibility(row, hiddenSessions.has(key.slice(ROW_PREFIX_SESSION.length)));
        });

        document.querySelectorAll('[data-row-key^="overflow:"]').forEach((row) => {
          const key = row.getAttribute('data-row-key') || '';
          applyRowVisibility(row, hiddenIds.has(key.slice(ROW_PREFIX_OVERFLOW.length)));
        });
      };

      let framePending = false;
      const scheduleApply = () => {
        if (framePending) return;
        framePending = true;
        const raf =
          typeof window.requestAnimationFrame === 'function'
            ? window.requestAnimationFrame
            : (callback) => window.setTimeout(callback, 16);
        raf(() => {
          framePending = false;
          try {
            applyDom();
          } catch (error) {
            console.error('[dsh-workspace-hidden] 应用隐藏状态失败', error);
          }
        });
      };

      ctx.effect(() => {
        const unsubscribeStore = store.subscribe(scheduleApply);
        const onStorage = (event) => {
          if (!event || event.key !== STORAGE_KEY) return;
          store.setHidden(loadHiddenRoots());
        };
        window.addEventListener('storage', onStorage);
        const observer = new window.MutationObserver(() => scheduleApply());
        observer.observe(document.body, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['style', 'class']
        });
        scheduleApply();
        return () => {
          unsubscribeStore();
          observer.disconnect();
          window.removeEventListener('storage', onStorage);
          if (detachSource) {
            try {
              detachSource();
            } catch (error) {
              // 忽略清理异常。
            }
            detachSource = null;
          }
        };
      }, '侧栏隐藏副作用');

      // ---------- 通知与控制器 ----------

      const notify = (text, action) => {
        let contextMenus = null;
        try {
          contextMenus = ctx.get('contextMenus');
        } catch (error) {
          contextMenus = null;
        }
        if (!contextMenus || typeof contextMenus.notify !== 'function') return;
        try {
          contextMenus.notify(text, true, action);
        } catch (error) {
          console.warn('[dsh-workspace-hidden] 发送通知失败', error);
        }
      };

      controller.hide = (workspaceId, title) => {
        if (typeof workspaceId !== 'string' || store.hidden.has(workspaceId)) return;
        const workspace = store.byId.get(workspaceId);
        const displayTitle = title || (workspace && workspace.title) || workspaceId;
        store.add(workspaceId);
        scheduleApply();
        notify('已隐藏工作区“' + displayTitle + '”', {
          label: '撤销',
          run: () => {
            controller.restore(workspaceId);
          }
        });
      };

      controller.restore = (workspaceId) => {
        store.remove(workspaceId);
        scheduleApply();
      };

      controller.restoreAll = () => {
        const count = store.hidden.size;
        if (count === 0) return;
        store.clear();
        scheduleApply();
        notify('已恢复全部 ' + count + ' 个隐藏的工作区');
      };

      controller.openPanel = () => setPanelOpen(true);
      controller.closePanel = () => setPanelOpen(false);

      // ---------- 右键菜单 ----------

      let contextMenus = null;
      try {
        contextMenus = ctx.get('contextMenus');
      } catch (error) {
        contextMenus = null;
      }

      if (contextMenus && typeof contextMenus.register === 'function') {
        ctx.effect(
          () =>
            contextMenus.register({
              id: 'workspace.hide',
              target: 'workspace',
              order: 200,
              resolve: (value) => {
                if (!value || typeof value.workspaceId !== 'string') return [];
                const hidden = store.hidden.has(value.workspaceId);
                return [
                  {
                    id: hidden ? 'workspace.unhide' : 'workspace.hide',
                    label: hidden ? '取消隐藏工作区' : '隐藏工作区',
                    icon: { key: 'workspace.hidden' },
                    run: () => {
                      if (hidden) controller.restore(value.workspaceId);
                      else controller.hide(value.workspaceId, value.displayTitle || value.path || '');
                    }
                  }
                ];
              }
            }),
          '工作区隐藏菜单'
        );
      }

      // ---------- 插槽注册 ----------

      if (ctx.slots && typeof ctx.slots.inject === 'function') {
        ctx.slots.inject('contextMenu.icon', () =>
          ctx.slots.register({ name: 'contextMenu.icon', key: 'workspace.hidden' }, EyeOffIcon)
        );

        ctx.slots.inject('sidebar.footer.action', () =>
          ctx.slots.register({ name: 'sidebar.footer.action', id: 'workspace-hidden', order: 20 }, FooterButton)
        );

        ctx.slots.inject('shell.overlay', () =>
          ctx.slots.register({ name: 'shell.overlay', id: 'workspace-hidden.panel' }, HiddenPanel)
        );
      }
    };

    return {
      inject: ['slots', 'contextMenus', 'workspaces'],
      apply
    };
  }
});
