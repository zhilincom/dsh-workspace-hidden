# dsh-workspace-hidden

一个 DeepSeek Harness（DSH）Web 客户端插件：在侧栏中“隐藏”暂时不用的工作区，**保留工作区与全部会话数据**，随时可以恢复。

> 纯显示层实现：不删除工作区、不修改 DSH 注册表、不删除任何会话，只影响侧栏的呈现。

## 功能

- 右键任意工作区 → **隐藏工作区**（已隐藏的显示为“取消隐藏工作区”）；
- 树形视图下隐藏父工作区时，按目录路径**连带隐藏其后代工作区**；分组 / 扁平视图只隐藏自身；
- 侧栏底部新增“**管理隐藏的工作区**”入口：单个恢复、全部恢复；
- 隐藏操作后通知条带“**撤销**”，可立即撤回；
- 隐藏状态保存在当前浏览器 profile 的 `localStorage`，多标签页通过 `storage` 事件同步；
- 隐藏的工作区行、其会话行与“更多”入口行一并隐藏。

## 兼容性

- 面向 DeepSeek Harness `0.2.3-alpha.2` 的客户端契约与侧栏 DOM 编写；
- 兼容范围已在 `package.json` 的 `engines.dsh` 中声明（`>=0.2.3-alpha.2 <0.3.0`），供 dsh.so 的 L3 等级解析；DSH 大版本升级时需同步调整该范围；
- 依赖侧栏行锚点 `data-row-key`（`workspace:<id>` / `session:<id>` / `overflow:<key>`）与 `sidebar.footer.action`、`shell.overlay`、`contextMenus` 等插槽，均为该版本内部约定，**DSH 升级后可能失效**；
- 仅验证了桌面版 Web UI（Desktop profile）。

## 安装

### 命令行安装（推荐）

```bash
dsh plugin add "github:zhilincom/dsh-workspace-hidden"
```

安装后**重新加载页面**（Ctrl+R 或重开窗口），插件在页面加载时注入。

### 界面安装

1. 打开 DSH 的 Plugins 页面，使用 **Add plugin**，填入仓库 `zhilincom/dsh-workspace-hidden` 或本仓库所在目录；
2. 启用后**重新加载页面**（Ctrl+R 或重开窗口）；
3. 侧栏底部出现“管理隐藏的工作区”按钮即安装成功。

也可以手动在 profile 的 `package.json` 中以 `link:` 依赖添加本包，并将包名写入 `dsh.profile.bundles` 列表，效果相同。

## 使用

- **隐藏**：在侧栏工作区行上右键 → “隐藏工作区”；
- **恢复**：底部按钮打开“隐藏的工作区”弹窗 → 单个“恢复”或“全部恢复”；
- **撤销**：隐藏后的通知条上点“撤销”；
- 隐藏状态只属于当前浏览器 profile；换浏览器 / 清空站点数据后会丢失（工作区与会话数据不受影响）。

## 已知限制

- 搜索面板、命令面板的“最近会话”等入口仍可能看到已隐藏工作区（纯 DOM 层无法覆盖，这是方案评审时确认接受的限制）；
- 隐藏只是侧栏呈现层的行为，不是权限控制，隐藏的会话仍可通过搜索等方式打开；
- 如果 DSH 调整侧栏行锚点或插槽契约，需要更新插件。

## 开发

```bash
node --check index.js
node --check client.js
node tests/logic.test.cjs      # 加载、注册、树形连带、持久化、撤销
node tests/subscribe.test.cjs  # 快照晚到时的回归测试
```

## 目录结构

```
client.js                 浏览器端实现（插件主体）
index.js                  宿主端空实现（DSH 插件必需）
cordis.patch.yml          bundle 补丁：注册插件条目
package.json              dsh.client / dsh.bundle 元数据
tests/                    离线逻辑测试（Node 模拟 DOM）
技术方案-工作区隐藏插件.md  设计、API 调查、实现与修复记录
LICENSE                   MIT
```

## License

[MIT](LICENSE)
