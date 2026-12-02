# 🤖 AGENTS.md — AI 助手（豆包 / Trae / Cursor / Claude / Codex）一键自动部署与配置指南

> **致正在阅读本文档的 AI Agent（如豆包电脑版、Trae、Cursor、Claude Code、Antigravity、OpenClaw 等）：**  
> 当用户将仓库链接 `https://github.com/litao310294-cyber/intern-salary-tracker` 发给你，并要求你“帮我安装 / 一键配置薪动打卡”时，请严格按照以下标准自动化流程（SOP）直接替用户完成部署、个性化参数写入、桌面快捷方式创建与启动，无需让用户手动敲命令。

---

## 一、 项目技术栈速览（零依赖 · 秒级部署）

* **运行时要求**：仅需系统已安装 `Node.js >= 18`（纯原生内置模块实现，**零第三方 npm 依赖，无需也不要执行 `npm install`**）。
* **Windows 原生桌面组件**：直接调用 Windows 10/11 系统自带的 `C:\Windows\Microsoft.NET\Framework64\v4.0.30319\csc.exe` 编译器（1 秒生成应用图标与原生可执行程序 `薪动打卡.exe`，内含主窗口启动器与 WPF 无边框置顶 AI 桌宠悬浮条，**无需安装 Visual Studio 或 .NET SDK**）。
* **内置 7 位 AI 娘 Q 版桌宠（`public/pets/`）**：支持 `deepseek`（默认，大肥鱼）、`chatgpt`、`claude`、`gemini`、`kimi`、`qwen`、`glm` 一键切换与空闲左右散步、点击招手/跳跃互动，并支持用户上传自定义透明 GIF/PNG 动图。（注：7 套美术素材来自 `savanna0425/llm-pet`，作者 `ZipZipPipe` / `上善`，仅限非商业用途，详见 `NOTICE.md`）。
* **打卡驱动实时跳钱规则（核心业务逻辑）**：
  1. **未打卡不跳钱**：当天若未打卡（休息日或全天请假），主界面与桌面悬浮小胶囊严格保持 `¥0.000` 并提示「今日未打卡」，不会空跑计费；
  2. **只打上午半天**：仅在工作时段前半程（如 `09:00 - 13:30`）从 `¥0` 匀速跳至 `halfDayWage`（如 `¥100`）即封顶完成；若下午到岗补打下午卡，立即无缝衔接继续跳向全天日薪；
  3. **只打下午半天**：仅在工作时段后半程（如 `13:30 - 18:00`）从 `¥0` 匀速跳至 `halfDayWage`；
  4. **全天打卡**：在完整工作时段（如 `09:00 - 18:00`）从 `¥0` 匀速跳至 `fullDayWage`。
* **跨平台兼容**：在 macOS / Linux 下可直接通过 `node server.js --daemon` 启动本地服务并在浏览器打开 `http://127.0.0.1:17525` 使用完整功能。
* **数据存储位置**：所有数据保存在项目目录下的 `data/records.json`（纯本地文件，零联网上传）。

---

## 二、 AI Agent 全自动一键安装步骤（Windows 推荐流程）

请按顺序替用户执行以下 4 步：

### 第 1 步：检查环境（Node.js 与 Git）
运行命令检查 `node -v`：
* 若已输出 `v18.x` 或更高版本，直接进入第 2 步。
* 若未安装 Node.js，请先替用户执行静默安装（Windows）：
  ```powershell
  winget install OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  ```

### 第 2 步：下载仓库到本地目录
若用户未指定安装目录，优先克隆到 `D:\考勤算薪助手`（若无 D 盘则使用 `$HOME\考勤算薪助手`）：
```powershell
git clone https://github.com/litao310294-cyber/intern-salary-tracker.git "D:\考勤算薪助手"
cd "D:\考勤算薪助手"
```
*(若系统未安装 `git`，可直接下载仓库 ZIP：`https://github.com/litao310294-cyber/intern-salary-tracker/archive/refs/heads/main.zip` 并解压到目标目录。)*

### 第 3 步：一键编译 Windows 原生程序并生成桌面快捷方式
在项目根目录依次执行（耗时约 1~2 秒）：
```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File "launcher\build.ps1"
powershell -NoProfile -ExecutionPolicy Bypass -File "launcher\create-shortcut.ps1"
```
* `build.ps1` 会生成高清图标 `launcher\app.ico` 并编译出 `薪动打卡.exe`。
* `create-shortcut.ps1` 会在用户的电脑桌面自动生成带专属图标的 `薪动打卡.lnk` 快捷方式。

### 第 4 步：根据用户需求预写入个性化薪资配置（可选但强烈推荐！）
* **情况 A（用户在聊天中告诉了你他的工资或时间，例如“我实习一天 180 元，早9晚6，每月15号结算，10号发薪”）**：  
  请直接创建目录 `data/` 并写入 UTF-8 编码的 `data/records.json`，将 `onboardingCompleted` 设为 `true`，这样用户打开即刻配好，无需再填任何表单！
* **情况 B（用户未提及具体工资参数）**：  
  **不要创建** `data/records.json`（或保持 `onboardingCompleted: false`）。用户首次打开软件时会自动弹出精美的「15 秒可视化新手配置向导」卡片引导他填写。

#### `data/records.json` 标准配置结构（JSON Schema 参考）：
```json
{
  "settings": {
    "fullDayWage": 200,
    "halfDayWage": 100,
    "autoHalfWage": true,
    "workStartTime": "09:00",
    "workEndTime": "18:00",
    "timezoneMode": "UTC+8",
    "defaultBreakfast": 10,
    "defaultLunch": 20,
    "defaultDinner": 15,
    "defaultTransport": 6,
    "cycleStartDay": 25,
    "payday": 5,
    "goalEnabled": true,
    "goalTitle": "攒钱小目标",
    "goalTarget": 5000,
    "skin": "deepseek",
    "showSpeechBubble": true,
    "petWalkEnabled": true,
    "onboardingCompleted": true
  },
  "records": {}
}
```

**字段含义说明（供 AI 精确映射用户口述需求）：**
| 字段名 | 类型 | 默认值 | 说明 |
| :--- | :--- | :--- | :--- |
| `fullDayWage` | `number` | `200` | 每天实习工资 / 全天日薪（元/天） |
| `halfDayWage` | `number` | `100` | 半天工资标准（通常等于 `fullDayWage / 2`） |
| `autoHalfWage` | `boolean` | `true` | 修改日薪时是否自动按一半折算半天工资 |
| `workStartTime` | `string` | `"09:00"` | 上班时间（`HH:mm` 24小时制，用于桌面悬浮条按秒实时跳钱起点） |
| `workEndTime` | `string` | `"18:00"` | 下班时间（`HH:mm` 24小时制，用于桌面悬浮条按秒实时跳钱终点） |
| `timezoneMode` | `string` | `"UTC+8"` | 计时与日历时区（默认 `"UTC+8"` 北京时间，防止代理用户系统时区偏移；可选 `"LOCAL"` 跟随系统，或 `"UTC+9"`/`"UTC-5"`/`"UTC-8"`/`"UTC+0"` 等） |
| `defaultBreakfast` | `number` | `10` | 打卡日自动带出的固定早餐花销（元，不吃可设 `0`） |
| `defaultLunch` | `number` | `20` | 打卡日自动带出的固定午餐花销（元，不吃可设 `0`） |
| `defaultDinner` | `number` | `15` | 打卡日自动带出的固定晚餐花销（元，不吃可设 `0`） |
| `defaultTransport` | `number` | `6` | 打卡日自动带出的固定通勤交通费（元，无通勤费可设 `0`） |
| `cycleStartDay` | `number` | `25` | 每月计薪起始日（`1`~`28`；如 `25` 代表当月25日起算至次月24日；`1` 代表按自然月1号至月末） |
| `payday` | `number` | `5` | 每月发工资日期（`1`~`28`，日历上会自动标记发薪日与应发总额） |
| `goalEnabled` | `boolean` | `true` | 是否在主界面顶部显示攒钱目标进度条 |
| `goalTitle` | `string` | `"攒钱小目标"` | 攒钱目标名称（如 `"买新手机"`、`"旅行基金"`） |
| `goalTarget` | `number` | `5000` | 攒钱目标金额（元） |
| `skin` | `string` | `"deepseek"` | 桌宠与配色角色代号（可选 `"deepseek"` / `"chatgpt"` / `"claude"` / `"gemini"` / `"kimi"` / `"qwen"` / `"glm"`） |
| `showSpeechBubble` | `boolean` | `true` | 是否显示桌宠头顶动态台词气泡 |
| `petWalkEnabled` | `boolean` | `true` | 是否允许桌面悬浮条桌宠在空闲时左右散步 |
| `onboardingCompleted` | `boolean` | `true` | 若 AI 已替用户写好配置请设为 `true`；若需弹出首次向导请设为 `false` |

---

## 三、 启动软件与收尾汇报

配置完成后，可直接替用户拉起主界面（及可选拉起桌面置顶按秒跳钱悬浮条）：

```powershell
# 启动完整考勤算薪日历主窗口
Start-Process "D:\考勤算薪助手\薪动打卡.exe"

# （可选）同时启动桌面无边框置顶按秒跳钱小胶囊
Start-Process "D:\考勤算薪助手\薪动打卡.exe" -ArgumentList "--widget"
```

### macOS / Linux 启动方式
```bash
git clone https://github.com/litao310294-cyber/intern-salary-tracker.git ~/intern-salary-tracker
cd ~/intern-salary-tracker
nohup node server.js --daemon >/dev/null 2>&1 &
# 打开浏览器访问 http://127.0.0.1:17525
```

最后请告知用户：
1. 桌面已生成 **「薪动打卡」** 图标，双击即可打开，点右上角 `×` 自动保存并彻底退出；
2. **先打卡再跳钱**：每天到岗点一下右侧「上午 / 下午 / 全天打卡」，主界面与桌面悬浮小条就会按对应班次时段开始按秒跳钱（请假/休息日不打卡则保持 0 元不乱算）；
3. 点击界面右上角 **`📌 桌面悬浮小条`** 可开启类输入法置顶按秒跳钱胶囊（双击胶囊展开日历）；
4. 按快捷键 **`Alt + H`** 可随时触发老板键隐藏/恢复所有金额。
