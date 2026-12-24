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

官网负责介绍 iPhone 日记和推荐作品。阅读站持有公开原文与版本。两边正文头尾都能跳到同一篇文章，传递公开的 edition_id，禁止添加剧情选择或读者身份。首页预告下方保留另外两个短梦和七夜起点。即使内容服务超时，App 首屏仍然独立可用。

- [完整目录](https://read.seep.im/v1/library.json) 按发布时间倒排，含 `series_id`、`series_title`、`motifs`、`api_url` 和 `canonical_url`。封面由新系列的 `art_url` 提供。旧接口 `latest.json` 和 `archive.json` 只覆盖 The Night Train。旧站迁移或回退时，完整目录返回 404 允许回到旧目录。
- 正文读 `/v1/editions/{edition_id}.json`。七夜使用 `nt-01-v1` 到 `nt-07-v1`，两个选择和可选跨夜引子。独立梦境使用 `pw-NN-v1`，三个结局，各自有插画。逐夜上线时无需重新部署官网。新系列或新协议须更新校验、导航和测试。请求无 Cookie 和来源标头。不能把失效链接偷偷换成新稿。
- 官网深链示例为 `/dreams/?edition=pw-01-v1`。助手可以附固定的 `&via=agent`，抵达后立即移除。选择保留在当前域的浏览器，两个站点不共享存储。故事页提供清除选项。跨域只允许官网读取 JSON，若设置 CSP，请将阅读站同时加入 connect-src 和 img-src。
- [智能体指引](https://seep.im/dreams/for-agents/) 提供接入、归因与交接示例。官网 Cloudflare 会为 robots 增加管理规则。定期复查两个站点的绝对链接、同篇版本号、站点地图和智能体入口。禁止把官网访问、机器抓取量和真实阅读混为同一指标。
- `python3 scripts/check_site.py` 复核静态文件、地图、结构化数据与原有提审页。运行 `node scripts/check_dreams.cjs` 需要 Node.js、Playwright 和 Chromium，可指定 `CHROME_PATH`。脚本离线拦截网页请求并提供两夜合成样例。传入至少两期的已编译 Read 目录可逐项比较所有版本，示例为 `node scripts/check_dreams.cjs ../seep-guru/.build/read-preview`。可选 `SCREEN_DIR` 指向已建的截图目录。外网验证需另查首页、深链、阅读与引子、数据来源、空库和跨域实际行为。普通 localhost 不在生产跨域白名单内。

## 发布

只部署 `public/` **里面**的内容，根路径应直接提供 `index.html`。不要发布整个仓库。应启用 HTTPS、目录首页、正确的媒体类型与 MP4 字节范围请求。保留两个提审页的独立路由，避免将所有请求重写到首页。

1. 切换前确认现有站点的回退版本、支持邮箱收件和素材公开使用范围。
2. 发布后运行 `python3 scripts/check_site.py --base https://seep.im/`，防止不同地址都返回同一份 HTML。另用未登录的手机浏览器检查视频、跳转、邮箱和证书。
3. 验收通过后再将 `https://seep.im/privacy/` 和 `https://seep.im/support/` 填入相应提审字段。营销网址为 `https://seep.im/`。
4. 确认 App 已在目标地区上架且商店链接有效后，在首页 `.actions` 中增加官方 App Store 徽章，保留样片入口。
