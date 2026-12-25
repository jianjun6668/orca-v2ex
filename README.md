# V2EX for Orca

等待 AI 编写代码或执行任务的间隙，在 Orca 右侧边栏顺手浏览 V2EX 技术社区动态。采用与 Orca 对话区一致的低对比度原生界面，支持免登录浏览与 Token 登录增强。

## 主要功能

- **一级频道直达**：顶栏直接平铺「热门」「最新」与你勾选的常用节点（支持横向滚轮、`‹ / ›` 箭头与 `[ / ]` 快捷键切换）。
- **全站 1,386 节点分类管理**：点击顶栏 `+` 以浮层方式按大类（热门 / 技术 / 创意职场 / Apple / 问答交易 / 生活城市 / 游戏好玩 / 已选）搜索并勾选常用节点，本地缓存 24 小时。
- **全站搜索**：点击顶栏放大镜（或按 `/`）接入 SOV2EX 全站搜索，支持综合 / 最新排序与滚动加载。
- **长帖阅读体验**：支持正文、楼主附言（Supplements）、回复分页滚动加载、只看 OP（楼主）、站内链接直接在侧边栏打开、外链与图片一键在外部浏览器打开。
- **阅读楼层记忆**：自动记录每篇帖子读到的最远楼层，再次打开时用分割线与 `新` 标记标出新增回复，支持一键跳到未读楼层；列表同时显示新回复增量 `(+N)`。
- **Token 登录与个人中心**：支持通过 V2EX Personal Access Token 登录（加密保存于 Orca `secrets:own`），解锁 API v2、提醒列表与后台轮询未读角标、我发布的主题追踪与快捷加附言入口。
- **键盘快捷操作**：`j / k` 选帖、`Enter` 打开、`Esc` 返回或收起浮层、`/` 搜索、`r` 刷新、`[ / ]` 切换频道。

## 界面预览

| 深色主题 · 话题列表 | 深色主题 · 节点分类管理 |
| --- | --- |
| ![深色话题列表](screenshots/dark-feed.jpg) | ![深色节点管理](screenshots/dark-nodes.jpg) |

| 浅色主题 · 话题列表 | 浅色主题 · 节点分类管理 | 浅色主题 · 正文与回复 |
| --- | --- | --- |
| ![浅色话题列表](screenshots/light-feed.jpg) | ![浅色节点管理](screenshots/light-nodes.jpg) | ![浅色正文与回复](screenshots/light-detail.jpg) |

## 安装

```bash
orca plugin install jianjun6668/orca-v2ex
```

## 目录结构

```text
v2ex/
├── orca-plugin.json   # 插件清单
├── worker.mjs         # 后台 Worker（V2EX API v1/v2、SOV2EX、图片代理、缓存与加密存储）
├── core.mjs           # 接口封装、数据标准化与节点分类逻辑
├── panel/
│   ├── index.html     # 侧边栏骨架结构
│   ├── style.css      # 主题变量与低对比度样式
│   ├── state.js       # 共享状态与工具函数
│   ├── rich.js        # 富文本安全渲染、内联图片与 Lightbox
│   ├── nodes.js       # 顶栏频道条、拖拽排序与全站节点浮层
│   ├── detail.js      # 详情页、附言、回复分页与楼层记忆
│   └── app.js         # 列表、搜索、个人中心与快捷键入口
├── offline.test.mjs   # 离线单元测试
└── README.md
```

## 本地校验与测试

```bash
node --test offline.test.mjs
orca plugin validate . --json
```
