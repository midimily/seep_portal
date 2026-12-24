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

## Seep Read 与智能体接入

官网只介绍 iPhone 日记并直链 [Seep Read](https://read.seep.im/)。首页不请求书库、故事或插画，新增作品无需部署官网。公开版次、互动、RSS、站点地图和 [完整目录](https://read.seep.im/v1/library.json) 均由阅读站维护。智能体通过[官网指引](https://seep.im/dreams/for-agents/)发现书库，选择对应版次的 `canonical_url`，原样分享。

旧的 `/dreams/` 指向书库，`/dreams/?edition=pw-01-v1` 指向同一篇。可兼容旧的 `&via=agent`，不会转发额外参数或本机选择。非法或含糊的编号提示读者重新选择，不替换成最新一期。

在 Cloudflare Pages 中保留仓库根目录的 `functions/dreams/index.js`，仅旧入口经过边缘函数。纯静态部署使用相同的浏览器跳转逻辑，关闭脚本时提供书库入口。用 Node 22、Playwright、Chromium 运行 `node scripts/check_dreams.cjs` 验证两种路径，浏览器路径可用 `CHROME_PATH` 指定。

## 发布

只部署 `public/` **里面**的内容，根路径应直接提供 `index.html`。不要发布整个仓库。应启用 HTTPS、目录首页、正确的媒体类型与 MP4 字节范围请求。保留两个提审页的独立路由，避免将所有请求重写到首页。

1. 切换前确认现有站点的回退版本、支持邮箱收件和素材公开使用范围。
2. 发布后运行 `python3 scripts/check_site.py --base https://seep.im/`，防止不同地址都返回同一份 HTML。另用未登录的手机浏览器检查视频、跳转、邮箱和证书。
3. 验收通过后再将 `https://seep.im/privacy/` 和 `https://seep.im/support/` 填入相应提审字段。营销网址为 `https://seep.im/`。
4. 确认 App 已在目标地区上架且商店链接有效后，在首页 `.actions` 中增加官方 App Store 徽章，保留样片入口。
