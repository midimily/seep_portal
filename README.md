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
- 如果 App 工程在同级的 `../seep`，先在该工程执行 `python3 harness/store/pages.py` 刷新提审页，再在此仓库执行 `python3 scripts/sync_pages.py`。也可给脚本传入解压后的两页所在目录。导入仅调整页眉标志的返回链接和样式，保留离线政策与问答正文。
- 运行 `python3 scripts/check_site.py` 检查本地链接、媒体文件及两份提审页。同级目录有提审原件时也会比对。运行 `python3 scripts/check_site.py --base http://127.0.0.1:4173/` 可验证五个页面的目录和 index.html 正文，包括目录网址和带 index.html 的网址。

## Nightly dreams 与智能体接入

官网首页、`/dreams/` 和静态开发页 `/dreams/for-agents/` 共用现有字体和配色。首页的连载预告只请求 `https://read.seep.im/v1/latest.json`。空库、超时、未启用或接口不兼容时不显示预告，保留导航、正文介绍和开发者入口。官网不托管试读稿或未发布内容。

- 阅读页按 `/v1/archive.json` 展示公开目录，按 `/v1/editions/{edition_id}.json` 读取正文、即时反馈和获准的前夜引子。直接访问总入口时先查最新摘要。每次只用服务端给出的版本，不能把过期链接偷偷指向另一篇。当前仅接受 `night-train` 英文系列的 `nt-01-v1` 到 `nt-07-v1`。新系列或新协议需要同步更新校验、文案与用例。
- 标准阅读路径是 `/dreams/?edition=nt-01-v1`。助手交接可以附加固定的 `&via=agent`，HTTPS 页面载入后去掉标记。无统计、无写入、无登录。不要让 CDN 丢失目录页的查询参数。引用时使用接口给出的 `canonical_url` 和 UTC 日期，阅读服务提供可直接抓取的每篇 HTML。
- 跨域请求不带凭据和引荐地址。阅读服务需允许来自 `https://seep.im` 的 GET，官网若配置 CSP，需在 `connect-src` 放行 `https://read.seep.im`。仅在官网本地存储保存 `seep.web.night-train.en.` 开头的选择。点击动作不发出请求。两站不共享存储，不上传私人日记。无存储时只给本次回应。
- 静态智能体说明提供 Node.js 和 curl 样例、引用、读者交接与失败行为。发布时一起上传 `llms.txt`、`robots.txt`、`sitemap.xml` 和 `dreams/`。核对托管层实际返回的 robots 规则与根站地图，不要让首页兜底覆盖这些文件。开发说明不得声称已提供读者 MCP、公开投稿或用户数据接口。
- `python3 scripts/check_site.py` 复核静态文件、地图、结构化数据与原有提审页。运行 `node scripts/check_dreams.cjs` 需要 Node.js、Playwright 和 Chromium，可指定 `CHROME_PATH`。脚本离线拦截网页请求并提供两夜合成样例。传入至少两期的已编译 Read 目录可逐项比较所有版本，示例为 `node scripts/check_dreams.cjs ../seep-guru/.build/read-preview`。可选 `SCREEN_DIR` 指向已建的截图目录。外网验证需另查首页、深链、阅读与引子、数据来源、空库和跨域实际行为。普通 localhost 不在生产跨域白名单内。

## 发布

只部署 `public/` **里面**的内容，根路径应直接提供 `index.html`。不要发布整个仓库。应启用 HTTPS、目录首页、正确的媒体类型与 MP4 字节范围请求。保留两个提审页的独立路由，避免将所有请求重写到首页。

1. 切换前确认现有站点的回退版本、支持邮箱收件和素材公开使用范围。
2. 发布后运行 `python3 scripts/check_site.py --base https://seep.im/`，防止不同地址都返回同一份 HTML。另用未登录的手机浏览器检查视频、跳转、邮箱和证书。
3. 验收通过后再将 `https://seep.im/privacy/` 和 `https://seep.im/support/` 填入相应提审字段。营销网址为 `https://seep.im/`。
4. 确认 App 已在目标地区上架且商店链接有效后，在首页 `.actions` 中增加官方 App Store 徽章，保留样片入口。
