# seep.im

Seep: Dream Journal 1.0.0 的英文静态官网。首屏提供七秒明信片预览，暂时没有中文切换或 App Store 下载入口。网站不接收用户的梦境，不加载第三方统计、字体或视频。

## 本地预览

在仓库根目录执行以下命令。页面本身无需编译或安装依赖，维护脚本使用 Python 3.9 或更高版本。

```sh
python3 -m http.server 4173 --bind 127.0.0.1 --directory public
```

在浏览器中打开 [首页](http://127.0.0.1:4173/)、[隐私政策](http://127.0.0.1:4173/privacy/) 和 [支持页](http://127.0.0.1:4173/support/)。也可以直接打开 `public/index.html` 查看版面。正式测试视频时使用支持 HTTP Range 的静态托管服务。

## 更新与检查

- `public/index.html`、`site.css`、`site.js` 控制首页。插画和界面来自 1.0.0 的虚构样例。四段视频由 SeaHouse、Dock、Mist、Above 转码为 720 × 1280、24 fps、七秒无声 H.264。每次点播仅请求选中的视频。
- `public/assets/fonts/` 包含由 Fontsource 5.3.1 分发的 DM Sans 与 EB Garamond 拉丁字形及相应 OFL 许可。
- 如果 App 工程在同级的 `../seep`，先确认提审源目录与当前发布版本一致，再在此仓库执行 `python3 scripts/sync_pages.py`。也可给脚本传入解压后的两页所在目录。导入器锁定 1.0.0 的两份六节页面，仅添加元数据和页眉返回链接及样式。切换 App 版本前，单独审查新政策并更新源目录、版本标记和节数断言。
- 运行 `python3 scripts/check_site.py` 检查本地链接、媒体文件及两份提审页。同级目录有提审原件时也会比对。运行 `python3 scripts/check_site.py --base http://127.0.0.1:4173/` 可验证七个页面的目录和 index.html 正文，包括目录网址和带 index.html 的网址。

## Seep Read 与智能体接入

官网只介绍 iPhone 日记并直链 [Seep Read](https://read.seep.im/)。首页不请求书库、故事或插画，新增作品无需部署官网。公开版次、互动、RSS、站点地图和 [完整目录](https://read.seep.im/v1/library.json) 均由阅读站维护。智能体通过[官网指引](https://seep.im/dreams/for-agents/)发现书库，选择对应版次的 `canonical_url`，原样分享。

旧的 `/dreams/` 指向书库，`/dreams/?edition=pw-01-v1` 指向同一篇。可兼容旧的 `&via=agent`，允许单个完整的 `utm_source=chatgpt.com`，不会转发任何查询参数或本机选择。非法或含糊的编号提示读者重新选择，不替换成最新一期。

在 Cloudflare Pages 中保留仓库根目录的 `functions/dreams/index.js`，仅旧入口经过边缘函数。纯静态部署使用相同的浏览器跳转逻辑，关闭脚本时提供书库入口。用 Node 22、Playwright、Chromium 运行 `node scripts/check_dreams.cjs` 验证两种路径，浏览器路径可用 `CHROME_PATH` 指定。

## 发布

只部署 `public/` **里面**的内容，根路径应直接提供 `index.html`。不要发布整个仓库。应启用 HTTPS、目录首页、正确的媒体类型与 MP4 字节范围请求。保留两个提审页的独立路由，避免将所有请求重写到首页。

1. 切换前确认现有站点的回退版本、支持邮箱收件和素材公开使用范围。
2. 发布后运行 `python3 scripts/check_site.py --base https://seep.im/`，防止不同地址都返回同一份 HTML。另用未登录的手机浏览器检查视频、跳转、邮箱和证书。
3. 验收通过后再将 `https://seep.im/privacy/` 和 `https://seep.im/support/` 填入相应提审字段。营销网址为 `https://seep.im/`。
4. 确认 App 已在目标地区上架且商店链接有效后，在首页 `.actions` 中增加官方 App Store 徽章，保留样片入口。

## 搜索、分享和阅读站验收

- 两篇英文指南在 `public/guides/`。站点地图仅列首页、两篇指南、隐私、支持与助手页。旧入口继续保留 noindex。首页与指南使用普通超链接，访客点击前不连接阅读站。只在助手页提供 Reader MCP 地址。
- `public/_headers` 只允许同源脚本，禁止页面发起后台连接。首页、指南和故事入口使用 no-transform 限制边缘插入统计脚本。隐私和支持保留 Cloudflare 邮箱保护，因此边缘仍可能插入外部脚本标签，浏览器必须在发出请求前阻止它。验收时同时检查真实网络请求和邮箱链接。
- 公开分享卡片位于 `public/assets/share/`。可用 `node scripts/share_cards.cjs` 从官网静帧、字体和文字重新渲染六张 1200 × 630 JPEG。脚本使用 Playwright 与 Chromium，已安装 Chrome 时可以设置 `CHROME_PATH`。
- 在运行中的本地静态服务上执行 `python3 scripts/check_site.py --base http://127.0.0.1:4173/` 和 `SCREEN_DIR=output/seo-geo/local node scripts/check_layout.cjs`。检查器验证 320、390、1280 像素排版、键盘操作、无脚本回退、隐私、媒体按需播放和失败恢复。
- 发布前先执行 `python3 scripts/check_reader.py`。它仅使用公开样例，在维护环境检查阅读站原文和 Reader 的只读工具。接口未通过时撤下对应说明，保留已验证的普通链接。系列入口可回退到书库的 `#pocket-worlds` 和 `#night-train`，无法访问的书单先隐藏，同步更新外链清单。
- 在分支的 Cloudflare Pages 预览通过下列检查后合并到 main。把 BASE 换为预览地址，发布后用 `https://seep.im/` 重跑。另用 `https://www.seep.im/` 核实提审入口和邮箱。确认上一正常版本可回退。发现错篇、额外请求、隐私或政策问题时先回退官网，保留当前 App 版本的提审正文。
- 本次沿用四个原有视频。`pages.dev` 有时对 Range 请求返回完整 MP4，因此预览检查要求本地、预览与正式文件逐字节相同，且正式域名的首尾两段都返回 206、正确的 Content-Range 和对应数据。若更换视频，应先在可分段访问的测试域名核验新文件，再更新比对基线。

```sh
python3 scripts/check_site.py --base "$BASE"
python3 scripts/check_pages.py "$BASE"
SCREEN_DIR=output/seo-geo/release node scripts/check_layout.cjs "$BASE"
```

观察前后各完整 28 天。分别记录各主机自然搜索表现、两条指南的抓取状态、可见非品牌查询的点击和独立会话的引用准确性。后台缺失的指标记未知，不据此推测安装数。
