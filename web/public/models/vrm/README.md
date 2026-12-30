# Optional VRoid `.vrm` Avatars

为了保持开源仓库体积轻量并避免再分发第三方示例模型，本目录默认不包含 `.vrm` 文件。
在未放入 `.vrm` 文件时，**程序会自动无缝回退到内置程序化动漫主角（`animeCharacter.ts`）**，所有移动、跳跃、滑翔与互动功能均正常运行。

如需启用真实头发物理（SpringBone）、自动眨眼/微笑表情与完整 Humanoid 骨骼：

1. 前往 [VRoid Hub](https://hub.vroid.com/) 或使用免费软件 [VRoid Studio](https://vroid.com/en/studio) 导出 `.vrm` 文件（注意遵守原模型作者授权协议）；
2. 将文件重命名为以下任意一个放入本目录：
   - `student_boy.vrm`
   - `student_girl.vrm`
3. 也可直接在 3D 校园 HUD 中点击「**导入本地 `.vrm`**」即时热加载，无需重启服务。
