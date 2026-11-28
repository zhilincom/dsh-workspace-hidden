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

`dsh plugin` 的 `--profile <name>` 是**必填项**，省略会报 `error: required option '--profile <name>' not specified`。请按实际的运行方式选择 profile：

```bash
# 桌面版（Desktop profile）
dsh plugin --profile desktop add "github:zhilincom/dsh-workspace-hidden"

# 浏览器 Web（web profile，由 dsh web 启动）
dsh plugin --profile web add "github:zhilincom/dsh-workspace-hidden"
```

说明：

- `--profile` 的值是 `~/.dsh/profiles`（Windows：`%USERPROFILE%\.dsh\profiles`）下的目录名；自建 profile（如 `tui`）换成对应名称即可，首次使用会自动初始化；
- `desktop` 是桌面版的保留 profile：需先启动过一次桌面版完成初始化，并在执行命令前**完全退出桌面版**，否则会提示 `Open DeepSeek Harness Desktop once to initialize its profile, then fully quit it before running dsh plugin --profile desktop.`；
- 桌面版随附的 `dsh` 命令使用安装包内置的 pnpm 执行安装，无需另装；以其他方式安装的 `dsh` 需要 PATH 中有 pnpm；
- 本包声明了 `dsh.bundle`，安装成功后会自动追加到该 profile 的 `dsh.profile.bundles`，无需手动启用；
- 若 pnpm 因构建脚本拦截而失败（本插件没有 `prepare` 脚本，通常不会遇到），按命令输出的提示把 `allowBuilds` 键加入该 profile 的 `pnpm-workspace.yaml` 后重试。

安装完成后**重启 DSH**（桌面版完全退出后重新打开；`dsh web` 需重启服务），让新的 bundle 层与客户端插件在启动时加载。本插件仅在 Desktop profile 实测通过，web profile 未验证。

### 界面安装

1. 打开 DSH 的 Plugins 页面，使用 **Add plugin**，填入仓库 `zhilincom/dsh-workspace-hidden` 或本仓库所在目录；
2. 启用后按页面提示重启 DSH；
3. 侧栏底部出现“管理隐藏的工作区”按钮即安装成功。

界面安装只作用于当前运行的 profile。

本地开发时，也可以把本目录以 `link:` 依赖装入 profile（同样会自动加入 `dsh.profile.bundles`）：

```bash
dsh plugin --profile desktop add "link:/path/to/dsh-workspace-hidden"
```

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
