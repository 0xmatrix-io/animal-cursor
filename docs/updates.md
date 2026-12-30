# 发布自动更新

两个客户端固定读取本仓库的 [最新签名清单](https://github.com/0xmatrix-io/animal-cursor/releases/latest/download/animal-cursor-update.json)。如需发布独立分支，请同时更换两个客户端的仓库路径、公钥和应用标识，再把首次构建分发给自己的用户。

1. 在 mac/Info.plist、windows/internal/updater/release.go 和 windows/cmd/resources/main.go 中使用同一个三段版本号，递增 Mac 的构建号。运行 README 中的测试和构建流程。
2. 将构建产物放入单独的发布目录。Windows 的文件名为 AnimalCursor-Windows-x64.exe。Mac 的首次安装文件为 AnimalCursor-macOS-arm64.dmg，自动更新使用 AnimalCursor-macOS-arm64.zip。ZIP 顶层必须是签名后的「动物光标.app」。
3. 在受信任的发布机上指定外部 Ed25519 私钥文件的位置。私钥使用 PKCS#8 PEM 格式，只允许所有者读取，禁止放入仓库或上传。两个客户端各自的 public.key 文件均为同一原始 32 字节公钥的标准 Base64 编码。
4. 按下面的示例生成并验证清单。版本号应与面向用户的客户端一致。

```sh
version=1.7.0
out="$PWD/release/$version"
mkdir -p "$out"
cp windows/build/动物光标.exe "$out/AnimalCursor-Windows-x64.exe"
ditto -c -k --keepParent mac/build/动物光标.app "$out/AnimalCursor-macOS-arm64.zip"
ANIMAL_CURSOR_SIGNING_KEY=/path/to/signing-key.pem node scripts/manifest.cjs sign "$version" "$out"
node scripts/manifest.cjs verify "$version" "$out"
```

创建与源码提交对应的 vX.Y.Z 标签和草稿，在草稿里放入上述三个程序包及 animal-cursor-update.json。确认文件正确后，再发布为 Latest。更新清单中 payload 和 signature 都是标准 Base64 字符串。签名覆盖解码后的原始 payload 字节。不要修改已发布版本的文件，修复时应提高版本号。
