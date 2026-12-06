# 🌐 AI 翻译 · Translator 1.7.1

- **原作者** · `@luvztroy`，原插件名为 **autoTranslate - Entire chat**
- **二次修改** · [Wuzhenshi](https://github.com/Wuzhenshi8874)（AI 协助）
- **下载** · [Translator.plugin](https://raw.githubusercontent.com/Wuzhenshi8874/-/translator/Translator.plugin)

用于支持插件的 **AyuGram / exteraGram Android** 客户端。支持整段聊天翻译和单条消息 AI 翻译。在兼容的客户端上，整段翻译沿用原生的加载动画和译文显示。

## 📲 安装与使用

1. 在客户端设置里启用插件引擎。下载 `Translator.plugin`，以文件形式发到「收藏夹」（Saved Messages），在客户端点开文件，安装并启用。
2. 进入「插件 → AI翻译 → 设置」，选择「目标语言」。默认引擎是 Google 翻译，也可以切换到 Yandex、DeepL、AI 或 Telegram 原生翻译。DeepL 需要单独填写它的 API Key。
3. **整段聊天** · 打开「整段聊天翻译」，回到聊天页面，点击顶部的翻译按钮。可以从聊天菜单里的「切换翻译引擎」切换服务。
4. **单条消息** · 配好下面的 AI 接口后，打开消息菜单并点「AI翻译」。这个入口直接使用 AI 接口，当前聊天可继续使用原先选定的引擎。

插件元数据声明的最低版本为 `11.12.0`。整段翻译和原生弹窗取决于客户端版本与所提供的接口。可参考 [exteraGram 插件引擎说明](https://plugins.exteragram.app/docs/setup)。

## ⚙️ 配置 AI 翻译

1. 在「自定义 AI 翻译配置」中，填入自己的 **OpenAI 兼容接口地址**（示例 `https://relay.example.com/v1`）和该服务的 **API Key**。也可以点「导入 JSON 配置」，粘贴含 `url`、`key` 和可选 `model` 的连接配置。
2. 填写 **Model ID**，或点「读取并选择模型」从接口返回的列表选择。如果服务不提供模型列表，可以手填。
3. 点「测试 AI 翻译」验证连接。要让整段聊天使用同一接口，再把「翻译引擎」切到「AI 翻译」。

## 🔄 翻译流程与数据

客户端触发翻译后，插件按所选引擎处理消息。自定义 AI 会把待译文本与目标语言发到配置地址的 `/chat/completions` 接口。返回的译文交给客户端显示，已完成的译文可在本地缓存。切换 AI 模型时，当前可见的译文会重新请求。

🔐 发布文件的中转站地址和 API Key 为空，通过客户端设置填写。选择外部翻译服务时，待译文本会发送给该服务。连接 JSON 和导出的调试日志适合留在本机，分享前请检查内容。
