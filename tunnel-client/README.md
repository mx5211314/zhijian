# 本机域名隧道

用户已有域名入口是 http://xin521.zh.kg/，本机 3000 提供前端构建与当前 API 18082 的代理。

frpc.exe 与 frpc.toml 是本机安装和私密配置，不提交 Git。需要恢复到其他机器时，通过私密渠道单独复制用户自己的配置与相应客户端；不要把服务商令牌放进源码或命令行。

根目录“启动网站.bat”负责启动当前后端、构建前端、检查本地 3000 和现有隧道。成功后只尝试 Chrome 无痕 / Edge InPrivate；找不到时只显示地址。使用 -NoBrowser 不打开浏览器，-LocalOnly 只启动本地预览。

根目录“停止网站.bat”只停止经路径核对属于本项目的服务和隧道，不停止共享 MySQL / Redis。旧 run-backend / run-frontend / run-frpc 入口仅保留本机历史用途，不作为当前启动方式。
