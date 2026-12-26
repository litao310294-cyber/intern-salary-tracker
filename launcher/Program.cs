using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing.Imaging;
using System.IO;
using System.Net;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Web.Script.Serialization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Input;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Effects;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using System.Windows.Threading;

namespace SalaryTrackerLauncher
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            string appDir = System.IO.Path.Combine(AppDomain.CurrentDomain.BaseDirectory).TrimEnd('\\', '/');
            bool isWidgetMode = false;
            bool startInDemo = false;
            bool openBank = false;

            if (args != null)
            {
                foreach (string a in args)
                {
                    if (string.Equals(a, "--widget", StringComparison.OrdinalIgnoreCase)) isWidgetMode = true;
                    if (string.Equals(a, "--demo", StringComparison.OrdinalIgnoreCase)) startInDemo = true;
                    if (string.Equals(a, "--bank", StringComparison.OrdinalIgnoreCase)) openBank = true;
                }
            }

            if (isWidgetMode)
            {
                bool createdNew;
                using (Mutex mutex = new Mutex(true, "Local\\SalaryTrackerFloatingCapsuleMutex", out createdNew))
                {
                    if (!createdNew) return;
                    System.Windows.Application app = new System.Windows.Application();
                    FloatingCapsuleWindow win = new FloatingCapsuleWindow(appDir, startInDemo);
                    app.Run(win);
                }
                return;
            }

            OpenMainCalendarApp(appDir, openBank);
        }

        public static void OpenMainCalendarApp(string appDir, bool openBank = false)
        {
            string serverScript = System.IO.Path.Combine(appDir, "server.js");
            string dataDir = System.IO.Path.Combine(appDir, "data");
            string runtimeFile = System.IO.Path.Combine(dataDir, ".runtime.json");

            if (!File.Exists(serverScript))
            {
                System.Windows.MessageBox.Show(
                    "未找到核心服务文件 server.js，请确认程序目录完整。\n路径：" + serverScript,
                    "薪动打卡", MessageBoxButton.OK, MessageBoxImage.Error);
                return;
            }

            int activePort = TryGetRunningPortFromRuntime(runtimeFile);
            if (activePort <= 0)
            {
                string nodeExe = FindNodeExecutable();
                if (string.IsNullOrEmpty(nodeExe))
                {
                    System.Windows.MessageBox.Show(
                        "未检测到 Node.js 运行环境（需 Node.js 18+），请先安装 Node.js。",
                        "考勤算薪助手", MessageBoxButton.OK, MessageBoxImage.Error);
                    return;
                }

                ProcessStartInfo psi = new ProcessStartInfo
                {
                    FileName = nodeExe,
                    Arguments = "\"" + serverScript + "\"",
                    WorkingDirectory = appDir,
                    CreateNoWindow = true,
                    UseShellExecute = false,
                    WindowStyle = ProcessWindowStyle.Hidden
                };

                try
                {
                    Process.Start(psi);
                }
                catch (Exception ex)
                {
                    System.Windows.MessageBox.Show(
                        "启动本地数据服务失败：" + ex.Message,
                        "考勤算薪助手", MessageBoxButton.OK, MessageBoxImage.Error);
                    return;
                }

                for (int i = 0; i < 45; i++)
                {
                    Thread.Sleep(100);
                    activePort = TryGetRunningPortFromRuntime(runtimeFile);
                    if (activePort > 0) break;
                }
            }

            if (activePort <= 0)
            {
                System.Windows.MessageBox.Show("新版本地服务未就绪，请关闭旧窗口后重试。", "薪动打卡",
                    MessageBoxButton.OK, MessageBoxImage.Warning);
                return;
            }
            LaunchStandaloneWindow("http://127.0.0.1:" + activePort + (openBank ? "/#ledger" : "/"), dataDir);
        }

        static int TryGetRunningPortFromRuntime(string runtimeFile)
        {
            if (!File.Exists(runtimeFile)) return -1;
            int candidate = -1;
            try
            {
                string json = File.ReadAllText(runtimeFile, Encoding.UTF8);
                Match m = Regex.Match(json, "\"port\"\\s*:\\s*(\\d+)");
                if (m.Success) int.TryParse(m.Groups[1].Value, out candidate);
            }
            catch { }

            if (candidate > 0 && CheckHealth(candidate)) return candidate;
            return -1;
        }

        static bool CheckHealth(int port)
        {
            if (port <= 0) return false;
            try
            {
                HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/health");
                req.Timeout = 400;
                req.ReadWriteTimeout = 400;
                using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                {
                    if (resp.StatusCode != HttpStatusCode.OK) return false;
                    using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        string health = sr.ReadToEnd();
                        return health.Contains("salary-tracker") && health.Contains("\"unifiedLedger\":true");
                    }
                }
            }
            catch { return false; }
        }

        static string FindNodeExecutable()
        {
            string[] candidates = new string[]
            {
                System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
                @"C:\Program Files\nodejs\node.exe",
                @"C:\Program Files (x86)\nodejs\node.exe"
            };
            foreach (string c in candidates)
            {
                if (File.Exists(c)) return c;
            }

            string pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (string dir in pathEnv.Split(';'))
            {
                if (string.IsNullOrWhiteSpace(dir)) continue;
                try
                {
                    string p = System.IO.Path.Combine(dir.Trim(), "node.exe");
                    if (File.Exists(p)) return p;
                }
                catch { }
            }
            return null;
        }

        static void LaunchStandaloneWindow(string url, string dataDir)
        {
            string[] browsers = new string[]
            {
                @"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
                @"C:\Program Files\Microsoft\Edge\Application\msedge.exe",
                System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\Edge\Application\msedge.exe"),
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                System.IO.Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };

            string profileDir = System.IO.Path.Combine(dataDir, ".window_profile");
            foreach (string browser in browsers)
            {
                if (File.Exists(browser))
                {
                    string args = string.Format(
                        "--app={0} --window-size=1350,900 --user-data-dir=\"{1}\" --no-first-run --no-default-browser-check --disable-features=msEdgeSidebarV2",
                        url, profileDir);
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browser,
                        Arguments = args,
                        UseShellExecute = false
                    });
                    return;
                }
            }

            Process.Start(new ProcessStartInfo { FileName = url, UseShellExecute = true });
        }
    }

    // 多帧 GIF / 静态贴纸解码缓存器（完美支持透明背景 GIF 循环播放）
    public class DecodedMascotAnimation
    {
        public List<BitmapSource> Frames = new List<BitmapSource>();
        public List<int> DelaysMs = new List<int>();
        public string FilePath = "";
        public DateTime FileWriteUtc = DateTime.MinValue;
    }

    public class FloatingCapsuleWindow : Window
    {
        [DllImport("user32.dll")]
        private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

        [DllImport("user32.dll")]
        private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        private const int HOTKEY_ID_PRIVACY = 9527;
        private const uint MOD_ALT = 0x0001;
        private const uint VK_H = 0x48;

        private static readonly string[] SKIN_CYCLE = new string[] { "deepseek", "chatgpt", "claude", "gemini", "kimi", "qwen", "glm" };

        private readonly string _appDir;
        private readonly string _dataDir;
        private readonly string _petsDir;
        private readonly string _templateMascotDir;
        private readonly string _recordsFile;
        private readonly string _runtimeFile;
        private readonly string _posFile;
        private DateTime _lastRecordsWriteUtc = DateTime.MinValue;
        private string _lastSyncedJson = "";

        private double _fullDayWage = 200.0;
        private double _halfDayWage = 100.0;
        private int _workStartSec = 9 * 3600;
        private int _workEndSec = 18 * 3600;
        private string _timezoneMode = "UTC+8";
        private bool _todayAM = false;
        private bool _todayPM = false;
        private bool _todayHasPunch = false;

        // 皮肤、动作槽位、散步开关与头顶气泡配置
        private string _skin = "deepseek";
        private bool _showSpeechBubble = true;
        private bool _petWalkEnabled = true;
        private Dictionary<string, string> _mascotSlots = new Dictionary<string, string>();
        private Dictionary<string, string> _customQuotes = new Dictionary<string, string>();

        private bool _privacyMode = false;
        private bool _demoMode = false;
        private DateTime _demoStartUtc = DateTime.UtcNow;

        // 动画、散步与互动计时状态
        private int _tickCount = 0;
        private string _activeMascotPath = "";
        private string _lastVectorKey = "";
        private string _currentPhase = "sleep";
        private DecodedMascotAnimation _currentAnim = null;
        private int _currentGifFrameIdx = 0;
        private DateTime _lastGifStepUtc = DateTime.UtcNow;
        private readonly Dictionary<string, DecodedMascotAnimation> _animCache = new Dictionary<string, DecodedMascotAnimation>();
        private readonly Dictionary<string, BitmapSource[][]> _spriteSheetCache = new Dictionary<string, BitmapSource[][]>();

        private DateTime _interactUntilUtc = DateTime.MinValue;
        private int _interactCounter = 0;
        private string _interactQuote = "";
        private DateTime _bookUntilUtc = DateTime.MinValue;
        private string _bookText = "";
        private static readonly string[] INTERACT_QUOTES = new string[]
        {
            "👋 嗨！被你点到啦，今天也在元气满满搬砖中~",
            "✨ 摸摸头！每一秒都在悄悄变成小钱钱哦~",
            "🎉 嘿嘿，离发薪日又近了一步！继续冲！",
            "🥤 别太累啦，喝口水伸个懒腰，我陪你一起赚~"
        };
        private int _spriteFrameIdx = 0;
        private DateTime _lastSpriteStepUtc = DateTime.UtcNow;
        // 散步状态机：0=待在原位, 1=向右散步, 2=原地歇脚, 3=向左走回
        private int _walkState = 0;
        private double _walkX = 0.0;
        private DateTime _walkPhaseStartUtc = DateTime.UtcNow;

        // WPF 视觉控件
        private Border _speechBubbleBorder;
        private TextBlock _speechBubbleText;
        private Border _outerBorder;
        private Grid _mascotHost;
        private TranslateTransform _mascotBobTransform;
        private System.Windows.Controls.Image _mascotImageCtrl;
        private Canvas _mascotVectorCanvas;
        private TextBlock _moneyText;
        private Border _tagPill;
        private TextBlock _tagPillText;
        private TextBlock _subStatusText;
        private Border _progressFill;
        private Button _btnDemo;

        public FloatingCapsuleWindow(string appDir, bool startInDemo)
        {
            _appDir = appDir;
            _dataDir = System.IO.Path.Combine(appDir, "data");
            _petsDir = System.IO.Path.Combine(appDir, "public", "pets");
            _templateMascotDir = System.IO.Path.Combine(appDir, "public", "mascots");
            _recordsFile = System.IO.Path.Combine(_dataDir, "records.json");
            _runtimeFile = System.IO.Path.Combine(_dataDir, ".runtime.json");
            _posFile = System.IO.Path.Combine(_dataDir, ".widget_pos.txt");
            _demoMode = startInDemo;
            _demoStartUtc = DateTime.UtcNow;

            Title = "薪动打卡 · 桌面悬浮条";
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowInTaskbar = false;
            ResizeMode = ResizeMode.NoResize;
            SizeToContent = SizeToContent.WidthAndHeight;

            BuildSkinnableCapsuleUI();
            RestoreWidgetPosition();
            ReloadRecordsIfChanged(true);

            MouseLeftButtonDown += OnCapsuleMouseDown;
            Loaded += OnWindowLoaded;
            Closed += OnWindowClosed;

            DispatcherTimer tickTimer = new DispatcherTimer
            {
                Interval = TimeSpan.FromMilliseconds(50)
            };
            tickTimer.Tick += (s, e) => OnAnimationAndDataTick();
            tickTimer.Start();

            DispatcherTimer syncTimer = new DispatcherTimer
            {
                Interval = TimeSpan.FromSeconds(1.2)
            };
            syncTimer.Tick += (s, e) => ReloadRecordsIfChanged(false);
            syncTimer.Start();

            UpdateLiveDisplay();
        }

        private void BuildSkinnableCapsuleUI()
        {
            StackPanel outerStack = new StackPanel
            {
                Orientation = Orientation.Vertical,
                Margin = new Thickness(12, 6, 12, 12)
            };

            // 1. 顶部桌宠舞台区：超清晰 124x134 大尺寸人偶站在工资条上方，旁边是对话气泡
            Grid topStage = new Grid
            {
                Margin = new Thickness(6, 0, 8, -14),
                HorizontalAlignment = HorizontalAlignment.Stretch
            };
            topStage.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });
            topStage.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });

            _mascotBobTransform = new TranslateTransform(0, 0);
            _mascotHost = new Grid
            {
                Width = 124,
                Height = 134,
                RenderTransform = _mascotBobTransform,
                VerticalAlignment = VerticalAlignment.Bottom,
                HorizontalAlignment = HorizontalAlignment.Left,
                Cursor = Cursors.Hand,
                ToolTip = "点我互动一下👋（不点就会自己乖乖散步和干活~）"
            };
            Panel.SetZIndex(_mascotHost, 20);
            _mascotHost.MouseLeftButtonDown += (s, e) =>
            {
                if (e.ClickCount == 1)
                {
                    _interactCounter = (_interactCounter + 1) % INTERACT_QUOTES.Length;
                    _interactQuote = INTERACT_QUOTES[_interactCounter];
                    _interactUntilUtc = DateTime.UtcNow.AddSeconds(2.2);
                    _spriteFrameIdx = 0;
                    _walkState = 0;
                    _walkX = 0;
                    _mascotBobTransform.X = 0;
                    _walkPhaseStartUtc = DateTime.UtcNow;
                    UpdateLiveDisplay();
                    e.Handled = true;
                }
            };

            _mascotImageCtrl = new System.Windows.Controls.Image
            {
                Width = 124,
                Height = 134,
                Stretch = Stretch.Uniform,
                Visibility = Visibility.Collapsed
            };
            RenderOptions.SetBitmapScalingMode(_mascotImageCtrl, BitmapScalingMode.HighQuality);

            _mascotVectorCanvas = new Canvas
            {
                Width = 90,
                Height = 90,
                Visibility = Visibility.Visible,
                VerticalAlignment = VerticalAlignment.Bottom
            };

            _mascotHost.Children.Add(_mascotImageCtrl);
            _mascotHost.Children.Add(_mascotVectorCanvas);

            _speechBubbleBorder = new Border
            {
                CornerRadius = new CornerRadius(14),
                Padding = new Thickness(12, 5, 12, 5),
                Margin = new Thickness(6, 0, 0, 24),
                HorizontalAlignment = HorizontalAlignment.Left,
                VerticalAlignment = VerticalAlignment.Bottom,
                BorderThickness = new Thickness(1),
                Effect = new DropShadowEffect
                {
                    BlurRadius = 8,
                    ShadowDepth = 2,
                    Opacity = 0.25,
                    Color = Colors.Black
                }
            };

            _speechBubbleText = new TextBlock
            {
                FontFamily = new FontFamily("Microsoft YaHei UI"),
                FontSize = 11.5,
                FontWeight = FontWeights.SemiBold,
                MaxWidth = 265,
                TextTrimming = TextTrimming.CharacterEllipsis,
                Text = "呼呼 Zzz... 打卡后开工跳钱~"
            };
            _speechBubbleBorder.Child = _speechBubbleText;
            _speechBubbleBorder.Cursor = Cursors.Hand;
            _speechBubbleBorder.ToolTip = "打开收支记账";
            _speechBubbleBorder.MouseLeftButtonDown += (s, e) =>
            {
                e.Handled = true;
                if (!_privacyMode) Program.OpenMainCalendarApp(_appDir, true);
            };

            Grid.SetColumn(_mascotHost, 0);
            Grid.SetColumn(_speechBubbleBorder, 1);
            topStage.Children.Add(_mascotHost);
            topStage.Children.Add(_speechBubbleBorder);

            // 2. 下方主悬浮胶囊条（金额 + 班次状态 + 进度条 + 操作按钮）
            _outerBorder = new Border
            {
                CornerRadius = new CornerRadius(22),
                BorderThickness = new Thickness(1.5),
                Padding = new Thickness(16, 9, 12, 9),
                MinWidth = 395,
                Effect = new DropShadowEffect
                {
                    BlurRadius = 16,
                    ShadowDepth = 4,
                    Opacity = 0.36,
                    Color = Colors.Black
                },
                ToolTip = "左键按住任意拖拽 · 双击展开考勤日历 · 🎨切换角色 · 💬开关气泡 · Alt+H老板键"
            };
            Panel.SetZIndex(_outerBorder, 5);

            Grid mainGrid = new Grid();
            mainGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = new GridLength(1, GridUnitType.Star) });
            mainGrid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto });

            // 左列：跳钱金额 + 班次进度 + 副文案 + 进度条
            StackPanel centerCol = new StackPanel
            {
                Orientation = Orientation.Vertical,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 12, 0)
            };

            StackPanel topMoneyRow = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                VerticalAlignment = VerticalAlignment.Center
            };

            _moneyText = new TextBlock
            {
                Text = "¥0.000",
                FontFamily = new FontFamily("Consolas, Microsoft YaHei UI"),
                FontSize = 19,
                FontWeight = FontWeights.ExtraBold,
                VerticalAlignment = VerticalAlignment.Center,
                MinWidth = 88
            };

            _tagPill = new Border
            {
                CornerRadius = new CornerRadius(9),
                Padding = new Thickness(8, 2, 8, 2),
                Margin = new Thickness(7, 0, 0, 0),
                VerticalAlignment = VerticalAlignment.Center
            };
            _tagPillText = new TextBlock
            {
                FontFamily = new FontFamily("Microsoft YaHei UI"),
                FontSize = 11,
                FontWeight = FontWeights.Bold,
                Text = "☕ 待打卡"
            };
            _tagPill.Child = _tagPillText;

            topMoneyRow.Children.Add(_moneyText);
            topMoneyRow.Children.Add(_tagPill);

            _subStatusText = new TextBlock
            {
                FontFamily = new FontFamily("Microsoft YaHei UI"),
                FontSize = 11,
                Margin = new Thickness(0, 2, 0, 5),
                TextTrimming = TextTrimming.CharacterEllipsis,
                MaxWidth = 245
            };

            Border progressTrack = new Border
            {
                Height = 4.5,
                CornerRadius = new CornerRadius(2.5),
                Background = new SolidColorBrush(Color.FromArgb(45, 148, 163, 184)),
                HorizontalAlignment = HorizontalAlignment.Stretch
            };
            _progressFill = new Border
            {
                Height = 4.5,
                CornerRadius = new CornerRadius(2.5),
                HorizontalAlignment = HorizontalAlignment.Left,
                Width = 0
            };
            progressTrack.Child = _progressFill;

            centerCol.Children.Add(topMoneyRow);
            centerCol.Children.Add(_subStatusText);
            centerCol.Children.Add(progressTrack);

            // 右列：快捷微缩操作按钮组
            StackPanel btnRow = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                VerticalAlignment = VerticalAlignment.Center
            };

            Button btnSkin = CreateMiniActionButton("🎨", "一键循环切换 7 位 AI 娘桌宠");
            btnSkin.Click += (s, e) => CycleNextSkin();

            Button btnBubble = CreateMiniActionButton("💬", "显示 / 隐藏头顶台词气泡");
            btnBubble.Click += (s, e) =>
            {
                _showSpeechBubble = !_showSpeechBubble;
                PersistQuickSettingPatch();
                UpdateLiveDisplay();
            };

            _btnDemo = CreateMiniActionButton("▶", "切换演示跳钱预览（方便拍视频展示）");
            _btnDemo.Click += (s, e) =>
            {
                _demoMode = !_demoMode;
                _demoStartUtc = DateTime.UtcNow;
                UpdateLiveDisplay();
            };

            Button btnPrivacy = CreateMiniActionButton("👁", "老板键：隐藏/显示金额（快捷键 Alt+H）");
            btnPrivacy.Click += (s, e) =>
            {
                _privacyMode = !_privacyMode;
                UpdateLiveDisplay();
            };

            Button btnExpand = CreateMiniActionButton("📅", "展开主日历窗口（也可直接双击胶囊）");
            Button btnBook = CreateMiniActionButton("账", "查看今日已记消费 · 点击气泡打开账本");
            btnBook.Click += (s, e) => ShowBookSummary();
            btnExpand.Click += (s, e) => Program.OpenMainCalendarApp(_appDir);

            Button btnClose = CreateMiniActionButton("✕", "关闭桌面悬浮条");
            btnClose.Click += (s, e) => Close();

            btnRow.Children.Add(btnSkin);
            btnRow.Children.Add(btnBubble);
            btnRow.Children.Add(_btnDemo);
            btnRow.Children.Add(btnPrivacy);
            btnRow.Children.Add(btnBook);
            btnRow.Children.Add(btnExpand);
            btnRow.Children.Add(btnClose);

            Grid.SetColumn(centerCol, 0);
            Grid.SetColumn(btnRow, 1);
            mainGrid.Children.Add(centerCol);
            mainGrid.Children.Add(btnRow);

            _outerBorder.Child = mainGrid;

            outerStack.Children.Add(topStage);
            outerStack.Children.Add(_outerBorder);
            Content = outerStack;
        }

        private Button CreateMiniActionButton(string label, string tooltip)
        {
            Button btn = new Button
            {
                Content = label,
                ToolTip = tooltip,
                Cursor = Cursors.Hand,
                Width = 22,
                Height = 22,
                Margin = new Thickness(2, 0, 0, 0),
                FontSize = 10.5,
                Foreground = new SolidColorBrush(Color.FromRgb(148, 163, 184)),
                Background = new SolidColorBrush(Color.FromArgb(30, 148, 163, 184)),
                BorderThickness = new Thickness(0)
            };

            FrameworkElementFactory borderFactory = new FrameworkElementFactory(typeof(Border));
            borderFactory.SetValue(Border.CornerRadiusProperty, new CornerRadius(11));
            borderFactory.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
            FrameworkElementFactory contentFactory = new FrameworkElementFactory(typeof(ContentPresenter));
            contentFactory.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            contentFactory.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            borderFactory.AppendChild(contentFactory);

            btn.Template = new ControlTemplate(typeof(Button)) { VisualTree = borderFactory };
            btn.MouseEnter += (s, e) => btn.Background = new SolidColorBrush(Color.FromArgb(80, 148, 163, 184));
            btn.MouseLeave += (s, e) => btn.Background = new SolidColorBrush(Color.FromArgb(30, 148, 163, 184));
            return btn;
        }

        private void ShowBookSummary()
        {
            if (_privacyMode) return;
            int port = GetActiveServerPort();
            _bookUntilUtc = DateTime.UtcNow.AddSeconds(8);
            _bookText = port > 0 ? "正在查看今日账本…" : "主窗口已关 · 点我打开账本同步";
            UpdateLiveDisplay();
            if (port <= 0) return;
            ThreadPool.QueueUserWorkItem(delegate
            {
                string text = "暂时读不到汇总 · 点我查看账本";
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/mail/pet");
                    req.Headers["X-Salary-Mail"] = "1";
                    req.Proxy = null;
                    req.AllowAutoRedirect = false;
                    req.Timeout = req.ReadWriteTimeout = 1800;
                    using (WebResponse resp = req.GetResponse())
                    using (StreamReader reader = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                    {
                        var data = new JavaScriptSerializer().Deserialize<Dictionary<string, string>>(reader.ReadToEnd());
                        if (data != null && data.ContainsKey("text")) text = data["text"];
                    }
                }
                catch (WebException) { }
                catch (IOException) { }
                catch (InvalidOperationException) { }
                catch (ArgumentException) { }
                Dispatcher.BeginInvoke(new Action(() =>
                {
                    if (!_privacyMode && DateTime.UtcNow < _bookUntilUtc) _bookText = text;
                }));
            });
        }

        private void CycleNextSkin()
        {
            int idx = Array.IndexOf(SKIN_CYCLE, _skin);
            _skin = SKIN_CYCLE[(idx + 1) % SKIN_CYCLE.Length];
            _lastVectorKey = "";
            PersistQuickSettingPatch();
            UpdateLiveDisplay();
        }

        private int GetActiveServerPort()
        {
            if (!File.Exists(_runtimeFile)) return -1;
            try
            {
                string json = File.ReadAllText(_runtimeFile, Encoding.UTF8);
                Match m = Regex.Match(json, "\"port\"\\s*:\\s*(\\d+)");
                if (m.Success)
                {
                    int port;
                    if (int.TryParse(m.Groups[1].Value, out port) && port > 0) return port;
                }
            }
            catch { }
            return -1;
        }

        private void PersistQuickSettingPatch()
        {
            int port = GetActiveServerPort();
            if (port > 0)
            {
                try
                {
                    HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/settings");
                    req.Method = "POST";
                    req.ContentType = "application/json";
                    req.Timeout = 800;
                    string payload = new JavaScriptSerializer().Serialize(new { skin = _skin, showSpeechBubble = _showSpeechBubble });
                    byte[] bytes = Encoding.UTF8.GetBytes(payload);
                    req.ContentLength = bytes.Length;
                    using (Stream reqStream = req.GetRequestStream()) reqStream.Write(bytes, 0, bytes.Length);
                    using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse()) { }
                    _lastSyncedJson = "";
                    return;
                }
                catch (WebException err)
                {
                    // 服务明确拒绝写入时，不得绕过它直接修改考勤文件。
                    if (err.Response != null)
                    {
                        err.Response.Close();
                        return;
                    }
                    if (err.Status != WebExceptionStatus.ConnectFailure) return;
                }
                catch { return; }
            }

            string tempPath = _recordsFile + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                if (!File.Exists(_recordsFile)) return;
                string raw = File.ReadAllText(_recordsFile, Encoding.UTF8);
                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 16 * 1024 * 1024;
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(raw);
                if (root == null || !root.ContainsKey("records") || !(root["records"] is Dictionary<string, object>)) return;
                foreach (var entry in (Dictionary<string, object>)root["records"])
                {
                    if (!Regex.IsMatch(entry.Key, @"^\d{4}-\d{2}-\d{2}$") || !(entry.Value is Dictionary<string, object>)) return;
                }
                if (!root.ContainsKey("settings"))
                {
                    root["settings"] = new Dictionary<string, object>();
                }
                var s = root["settings"] as Dictionary<string, object>;
                if (s == null) return;
                s["skin"] = _skin;
                s["showSpeechBubble"] = _showSpeechBubble;
                File.WriteAllText(tempPath, ser.Serialize(root), new UTF8Encoding(false));
                if (GetActiveServerPort() != port) return;
                if (File.ReadAllText(_recordsFile, Encoding.UTF8) != raw) return;
                File.Replace(tempPath, _recordsFile, null);
                _lastRecordsWriteUtc = File.GetLastWriteTimeUtc(_recordsFile);
            }
            catch { }
            finally
            {
                try { File.Delete(tempPath); } catch { }
            }
        }

        private void OnCapsuleMouseDown(object sender, MouseButtonEventArgs e)
        {
            if (e.ClickCount == 2)
            {
                Program.OpenMainCalendarApp(_appDir);
                return;
            }
            if (e.LeftButton == MouseButtonState.Pressed)
            {
                try
                {
                    DragMove();
                    SaveWidgetPosition();
                }
                catch { }
            }
        }

        private void OnWindowLoaded(object sender, RoutedEventArgs e)
        {
            IntPtr hwnd = new WindowInteropHelper(this).Handle;
            HwndSource source = HwndSource.FromHwnd(hwnd);
            if (source != null)
            {
                source.AddHook(WndProc);
                RegisterHotKey(hwnd, HOTKEY_ID_PRIVACY, MOD_ALT, VK_H);
            }
        }

        private void OnWindowClosed(object sender, EventArgs e)
        {
            SaveWidgetPosition();
            try
            {
                IntPtr hwnd = new WindowInteropHelper(this).Handle;
                UnregisterHotKey(hwnd, HOTKEY_ID_PRIVACY);
            }
            catch { }
        }

        private IntPtr WndProc(IntPtr hwnd, int msg, IntPtr wParam, IntPtr lParam, ref bool handled)
        {
            const int WM_HOTKEY = 0x0312;
            if (msg == WM_HOTKEY && wParam.ToInt32() == HOTKEY_ID_PRIVACY)
            {
                _privacyMode = !_privacyMode;
                UpdateLiveDisplay();
                handled = true;
            }
            return IntPtr.Zero;
        }

        private void RestoreWidgetPosition()
        {
            Rect workArea = SystemParameters.WorkArea;
            Left = workArea.Right - 465;
            Top = workArea.Bottom - 125;

            if (File.Exists(_posFile))
            {
                try
                {
                    string[] parts = File.ReadAllText(_posFile, Encoding.UTF8).Split(',');
                    if (parts.Length == 2)
                    {
                        double x, y;
                        if (double.TryParse(parts[0], out x) && double.TryParse(parts[1], out y))
                        {
                            if (x >= 0 && x <= workArea.Right - 140 && y >= 0 && y <= workArea.Bottom - 50)
                            {
                                Left = x;
                                Top = y;
                            }
                        }
                    }
                }
                catch { }
            }
        }

        private void SaveWidgetPosition()
        {
            try
            {
                if (!Directory.Exists(_dataDir)) Directory.CreateDirectory(_dataDir);
                File.WriteAllText(_posFile, Math.Round(Left) + "," + Math.Round(Top), Encoding.UTF8);
            }
            catch { }
        }

        private static int ParseTimeSec(string hhmm, int fallback)
        {
            if (string.IsNullOrEmpty(hhmm)) return fallback;
            string[] p = hhmm.Trim().Split(':');
            if (p.Length != 2) return fallback;
            int h, m;
            if (int.TryParse(p[0], out h) && int.TryParse(p[1], out m)) return h * 3600 + m * 60;
            return fallback;
        }

        private static double ToDouble(object obj, double fallback)
        {
            if (obj == null) return fallback;
            double v;
            if (double.TryParse(Convert.ToString(obj), out v)) return v;
            return fallback;
        }

        private DateTime GetCurrentTime()
        {
            string m = (_timezoneMode ?? "UTC+8").Trim().ToUpperInvariant();
            if (m == "LOCAL") return DateTime.Now;
            Match match = Regex.Match(m, @"^UTC([+-]\d{1,2}(?:\.\d)?)$");
            double offset = 8.0;
            if (match.Success) double.TryParse(match.Groups[1].Value, out offset);
            return DateTime.UtcNow.AddHours(offset);
        }

        private void ReloadRecordsIfChanged(bool force)
        {
            try
            {
                string raw = null;

                // 优先直接向本地运行中的 server.js 拉取实时状态，彻底解决偶尔不同步的问题！
                int port = GetActiveServerPort();
                if (port > 0)
                {
                    try
                    {
                        HttpWebRequest req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + port + "/api/state");
                        req.Timeout = 500;
                        req.ReadWriteTimeout = 500;
                        using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
                        {
                            if (resp.StatusCode == HttpStatusCode.OK)
                            {
                                using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
                                {
                                    raw = sr.ReadToEnd();
                                }
                            }
                        }
                    }
                    catch { raw = null; }
                }

                if (!string.IsNullOrEmpty(raw))
                {
                    if (!force && raw == _lastSyncedJson) return;
                    _lastSyncedJson = raw;
                }
                else
                {
                    if (!File.Exists(_recordsFile)) return;
                    DateTime wt = File.GetLastWriteTimeUtc(_recordsFile);
                    if (!force && wt == _lastRecordsWriteUtc) return;
                    _lastRecordsWriteUtc = wt;
                    raw = File.ReadAllText(_recordsFile, Encoding.UTF8);
                }

                JavaScriptSerializer ser = new JavaScriptSerializer();
                ser.MaxJsonLength = 16 * 1024 * 1024;
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(raw);
                if (root == null) return;

                if (root.ContainsKey("settings") && root["settings"] is Dictionary<string, object>)
                {
                    var s = (Dictionary<string, object>)root["settings"];
                    _fullDayWage = ToDouble(s.ContainsKey("fullDayWage") ? s["fullDayWage"] : null, 200);
                    _halfDayWage = ToDouble(s.ContainsKey("halfDayWage") ? s["halfDayWage"] : null, _fullDayWage / 2.0);
                    _workStartSec = ParseTimeSec(s.ContainsKey("workStartTime") ? Convert.ToString(s["workStartTime"]) : "09:00", 9 * 3600);
                    _workEndSec = ParseTimeSec(s.ContainsKey("workEndTime") ? Convert.ToString(s["workEndTime"]) : "18:00", 18 * 3600);
                    if (_workEndSec <= _workStartSec) _workEndSec = _workStartSec + 8 * 3600;
                    _timezoneMode = s.ContainsKey("timezoneMode") && !string.IsNullOrWhiteSpace(Convert.ToString(s["timezoneMode"]))
                        ? Convert.ToString(s["timezoneMode"]).Trim()
                        : "UTC+8";

                    string sk = s.ContainsKey("skin") ? Convert.ToString(s["skin"]).Trim().ToLowerInvariant() : "deepseek";
                    if (sk == "whale") sk = "deepseek";
                    else if (sk == "cat") sk = "gemini";
                    else if (sk == "capy") sk = "claude";
                    else if (sk == "pixel" || sk == "gpt") sk = "chatgpt";
                    if (Array.IndexOf(SKIN_CYCLE, sk) >= 0) _skin = sk;

                    _showSpeechBubble = !s.ContainsKey("showSpeechBubble") || Convert.ToBoolean(s["showSpeechBubble"]);
                    _petWalkEnabled = !s.ContainsKey("petWalkEnabled") || Convert.ToBoolean(s["petWalkEnabled"]);

                    _mascotSlots.Clear();
                    if (s.ContainsKey("mascotSlots") && s["mascotSlots"] is Dictionary<string, object>)
                    {
                        var ms = (Dictionary<string, object>)s["mascotSlots"];
                        foreach (var kv in ms) _mascotSlots[kv.Key] = Convert.ToString(kv.Value ?? "").Trim();
                    }

                    _customQuotes.Clear();
                    if (s.ContainsKey("customQuotes") && s["customQuotes"] is Dictionary<string, object>)
                    {
                        var cq = (Dictionary<string, object>)s["customQuotes"];
                        foreach (var kv in cq) _customQuotes[kv.Key] = Convert.ToString(kv.Value ?? "").Trim();
                    }

                }

                string todayKey = GetCurrentTime().ToString("yyyy-MM-dd");
                _todayHasPunch = false;
                _todayAM = false;
                _todayPM = false;

                if (root.ContainsKey("records") && root["records"] is Dictionary<string, object>)
                {
                    var recs = (Dictionary<string, object>)root["records"];
                    if (recs.ContainsKey(todayKey) && recs[todayKey] is Dictionary<string, object>)
                    {
                        var r = (Dictionary<string, object>)recs[todayKey];
                        bool am = r.ContainsKey("am") && Convert.ToBoolean(r["am"]);
                        bool pm = r.ContainsKey("pm") && Convert.ToBoolean(r["pm"]);
                        _todayAM = am;
                        _todayPM = pm;
                        _todayHasPunch = am || pm;

                    }
                }
            }
            catch { }
        }

        private string ResolveMascotFilePath(string phase)
        {
            if (phase == "boss") return "";

            // 1. 优先读取用户在界面上传的状态专属动图或通用动图
            string[] checkSlots = new string[] { phase, "all" };
            foreach (string sl in checkSlots)
            {
                if (_mascotSlots.ContainsKey(sl) && !string.IsNullOrEmpty(_mascotSlots[sl]))
                {
                    string p = System.IO.Path.Combine(_dataDir, System.IO.Path.GetFileName(_mascotSlots[sl]));
                    if (File.Exists(p)) return p;
                }
            }

            // 2. 其次读取 public/mascots/ 下的默认模板文件 (<skin>_<phase>.gif/.png/.webp/.jpg)
            if (Directory.Exists(_templateMascotDir))
            {
                string[] exts = new string[] { ".gif", ".png", ".webp", ".jpg" };
                foreach (string sl in checkSlots)
                {
                    foreach (string ext in exts)
                    {
                        string tp = System.IO.Path.Combine(_templateMascotDir, _skin + "_" + sl + ext);
                        if (File.Exists(tp)) return tp;
                    }
                }
            }

            return "";
        }

        private DecodedMascotAnimation LoadOrGetAnimation(string filePath)
        {
            try
            {
                DateTime wt = File.GetLastWriteTimeUtc(filePath);
                if (_animCache.ContainsKey(filePath) && _animCache[filePath].FileWriteUtc == wt)
                {
                    return _animCache[filePath];
                }

                DecodedMascotAnimation anim = new DecodedMascotAnimation
                {
                    FilePath = filePath,
                    FileWriteUtc = wt
                };

                string ext = System.IO.Path.GetExtension(filePath).ToLowerInvariant();
                if (ext == ".gif")
                {
                    using (System.Drawing.Image gifImg = System.Drawing.Image.FromFile(filePath))
                    {
                        FrameDimension dim = new FrameDimension(gifImg.FrameDimensionsList[0]);
                        int frameCount = gifImg.GetFrameCount(dim);

                        byte[] delayBytes = null;
                        try
                        {
                            PropertyItem prop = gifImg.GetPropertyItem(0x5100); // PropertyTagFrameDelay
                            if (prop != null) delayBytes = prop.Value;
                        }
                        catch { }

                        for (int i = 0; i < frameCount; i++)
                        {
                            gifImg.SelectActiveFrame(dim, i);
                            using (System.Drawing.Bitmap bmp = new System.Drawing.Bitmap(gifImg.Width, gifImg.Height, System.Drawing.Imaging.PixelFormat.Format32bppArgb))
                            {
                                using (System.Drawing.Graphics g = System.Drawing.Graphics.FromImage(bmp))
                                {
                                    g.Clear(System.Drawing.Color.Transparent);
                                    g.DrawImage(gifImg, 0, 0, gifImg.Width, gifImg.Height);
                                }
                                BitmapSource bs = ConvertBitmapToSource(bmp);
                                anim.Frames.Add(bs);
                            }

                            int delayMs = 90;
                            if (delayBytes != null && delayBytes.Length >= (i + 1) * 4)
                            {
                                int centiSec = BitConverter.ToInt32(delayBytes, i * 4);
                                delayMs = Math.Max(30, centiSec * 10);
                            }
                            anim.DelaysMs.Add(delayMs);
                        }
                    }
                }
                else
                {
                    BitmapImage bi = new BitmapImage();
                    bi.BeginInit();
                    bi.CacheOption = BitmapCacheOption.OnLoad;
                    bi.UriSource = new Uri(filePath);
                    bi.EndInit();
                    bi.Freeze();
                    anim.Frames.Add(bi);
                    anim.DelaysMs.Add(1000);
                }

                _animCache[filePath] = anim;
                return anim;
            }
            catch
            {
                return null;
            }
        }

        private static BitmapSource ConvertBitmapToSource(System.Drawing.Bitmap bmp)
        {
            var rect = new System.Drawing.Rectangle(0, 0, bmp.Width, bmp.Height);
            var bmpData = bmp.LockBits(rect, ImageLockMode.ReadOnly, System.Drawing.Imaging.PixelFormat.Format32bppPArgb);
            try
            {
                BitmapSource bs = BitmapSource.Create(
                    bmp.Width, bmp.Height,
                    96, 96,
                    PixelFormats.Pbgra32,
                    null,
                    bmpData.Scan0,
                    bmpData.Stride * bmp.Height,
                    bmpData.Stride);
                bs.Freeze();
                return bs;
            }
            finally
            {
                bmp.UnlockBits(bmpData);
            }
        }

        private BitmapSource[][] LoadOrGetSpriteSheet(string skin)
        {
            if (_spriteSheetCache.ContainsKey(skin)) return _spriteSheetCache[skin];
            string sheetPath = System.IO.Path.Combine(_petsDir, skin, "spritesheet.png");
            if (!File.Exists(sheetPath)) return null;

            try
            {
                BitmapImage full = new BitmapImage();
                full.BeginInit();
                full.CacheOption = BitmapCacheOption.OnLoad;
                full.UriSource = new Uri(sheetPath);
                full.EndInit();
                full.Freeze();

                int cellW = 192;
                int cellH = 208;
                int rows = 9;
                int cols = 8;
                if (full.PixelWidth < cellW || full.PixelHeight < cellH) return null;

                BitmapSource[][] grid = new BitmapSource[rows][];
                for (int r = 0; r < rows; r++)
                {
                    grid[r] = new BitmapSource[cols];
                    for (int c = 0; c < cols; c++)
                    {
                        if ((c + 1) * cellW <= full.PixelWidth && (r + 1) * cellH <= full.PixelHeight)
                        {
                            CroppedBitmap crop = new CroppedBitmap(full, new Int32Rect(c * cellW, r * cellH, cellW, cellH));
                            crop.Freeze();
                            grid[r][c] = crop;
                        }
                    }
                }
                _spriteSheetCache[skin] = grid;
                return grid;
            }
            catch
            {
                return null;
            }
        }

        private void OnAnimationAndDataTick()
        {
            _tickCount++;

            // 1. 优先播放用户自定义上传的 GIF 动图
            if (_currentAnim != null)
            {
                if (_currentAnim.Frames.Count > 1)
                {
                    int waitMs = _currentAnim.DelaysMs[_currentGifFrameIdx % _currentAnim.DelaysMs.Count];
                    if ((DateTime.UtcNow - _lastGifStepUtc).TotalMilliseconds >= waitMs)
                    {
                        _currentGifFrameIdx = (_currentGifFrameIdx + 1) % _currentAnim.Frames.Count;
                        _mascotImageCtrl.Source = _currentAnim.Frames[_currentGifFrameIdx];
                        _lastGifStepUtc = DateTime.UtcNow;
                    }
                    _mascotBobTransform.Y = 0;
                }
                else
                {
                    _mascotBobTransform.Y = Math.Sin(_tickCount * 0.14) * 2.0;
                }
                _mascotBobTransform.X = 0;
            }
            else if (_currentPhase != "boss")
            {
                // 2. 7 位 AI 娘 spritesheet.png 帧动画 + 沿着悬浮条顶部边缘左右散步
                BitmapSource[][] sheet = LoadOrGetSpriteSheet(_skin);
                if (sheet != null)
                {
                    DateTime nowUtc = DateTime.UtcNow;
                    bool isInteracting = nowUtc < _interactUntilUtc;

                    int row = 6;
                    int frames = 6;
                    int intervalMs = 150;

                    if (isInteracting)
                    {
                        if (_interactCounter % 2 == 0) { row = 3; frames = 4; intervalMs = 145; } // 招手互动
                        else { row = 4; frames = 5; intervalMs = 135; } // 开心跳跃互动
                        _walkX = 0;
                        _mascotBobTransform.X = 0;
                        _mascotBobTransform.Y = 0;
                    }
                    else if (_petWalkEnabled && !_privacyMode)
                    {
                        double phaseSec = (nowUtc - _walkPhaseStartUtc).TotalSeconds;
                        // 0=待在原位(9s) -> 1=向右散步(3.8s) -> 2=停下做动作(4s) -> 3=向左走回(3.8s)
                        if (_walkState == 0)
                        {
                            _walkX = 0;
                            if (phaseSec >= 9.0) { _walkState = 1; _walkPhaseStartUtc = nowUtc; }
                        }
                        else if (_walkState == 1)
                        {
                            _walkX = Math.Min(195.0, (phaseSec / 3.8) * 195.0);
                            if (phaseSec >= 3.8) { _walkState = 2; _walkPhaseStartUtc = nowUtc; }
                        }
                        else if (_walkState == 2)
                        {
                            _walkX = 195.0;
                            if (phaseSec >= 4.0) { _walkState = 3; _walkPhaseStartUtc = nowUtc; }
                        }
                        else
                        {
                            _walkX = Math.Max(0.0, 195.0 - (phaseSec / 3.8) * 195.0);
                            if (phaseSec >= 3.8) { _walkState = 0; _walkX = 0.0; _walkPhaseStartUtc = nowUtc; }
                        }

                        _mascotBobTransform.X = _walkX;
                        _mascotBobTransform.Y = 0;
                    }
                    else
                    {
                        _walkState = 0;
                        _walkX = 0;
                        _mascotBobTransform.X = 0;
                        _mascotBobTransform.Y = 0;
                    }

                    if (!isInteracting)
                    {
                        if (_walkState == 1) { row = 1; frames = 8; intervalMs = 105; }
                        else if (_walkState == 3) { row = 2; frames = 8; intervalMs = 105; }
                        else if (_currentPhase == "rich") { row = 4; frames = 5; intervalMs = 135; } // jump
                        else if (_currentPhase == "work") { row = 7; frames = 6; intervalMs = 135; } // work
                        else { row = 6; frames = 6; intervalMs = 175; } // waiting
                    }

                    if ((nowUtc - _lastSpriteStepUtc).TotalMilliseconds >= intervalMs)
                    {
                        _spriteFrameIdx = (_spriteFrameIdx + 1) % frames;
                        BitmapSource frm = sheet[row][_spriteFrameIdx];
                        if (frm != null) _mascotImageCtrl.Source = frm;
                        _lastSpriteStepUtc = nowUtc;
                    }
                }
                else
                {
                    _mascotBobTransform.X = 0;
                    _mascotBobTransform.Y = Math.Sin(_tickCount * 0.14) * 2.2;
                }
            }
            else
            {
                _mascotBobTransform.X = 0;
                _mascotBobTransform.Y = 0;
            }

            if (_tickCount % 2 == 0)
            {
                UpdateLiveDisplay();
            }
        }

        private void RenderBuiltInVectorMascot(string skin, string phase)
        {
            string pawPhase = (skin == "cat" && (phase == "work" || phase == "rich")) ? ((_tickCount / 4) % 2).ToString() : "0";
            string key = skin + "|" + phase + "|" + pawPhase;
            if (key == _lastVectorKey) return;
            _lastVectorKey = key;

            _mascotVectorCanvas.Children.Clear();

            if (phase == "boss")
            {
                Ellipse circle = new Ellipse { Width = 34, Height = 34, Fill = BrushHex("#475569"), Stroke = BrushHex("#94A3B8"), StrokeThickness = 2 };
                Canvas.SetLeft(circle, 7); Canvas.SetTop(circle, 7);
                System.Windows.Shapes.Path hand = new System.Windows.Shapes.Path
                {
                    Data = Geometry.Parse("M 24,15 L 24,24 L 31,28"),
                    Stroke = BrushHex("#F8FAFC"),
                    StrokeThickness = 2.5,
                    StrokeStartLineCap = PenLineCap.Round,
                    StrokeEndLineCap = PenLineCap.Round
                };
                _mascotVectorCanvas.Children.Add(circle);
                _mascotVectorCanvas.Children.Add(hand);
                return;
            }

            if (skin == "cat")
            {
                Polygon earL = new Polygon { Points = PointCollection.Parse("10,20 12,7 21,15"), Fill = Brushes.White, Stroke = BrushHex("#FB7185"), StrokeThickness = 1.8 };
                Polygon earR = new Polygon { Points = PointCollection.Parse("38,20 36,7 27,15"), Fill = Brushes.White, Stroke = BrushHex("#FB7185"), StrokeThickness = 1.8 };
                Ellipse head = new Ellipse { Width = 32, Height = 25, Fill = Brushes.White, Stroke = BrushHex("#FDA4AF"), StrokeThickness = 1.8 };
                Canvas.SetLeft(head, 8); Canvas.SetTop(head, 13);

                _mascotVectorCanvas.Children.Add(earL);
                _mascotVectorCanvas.Children.Add(earR);
                _mascotVectorCanvas.Children.Add(head);

                if (phase == "rich")
                {
                    Rectangle gL = new Rectangle { Width = 9, Height = 5, RadiusX = 1.5, RadiusY = 1.5, Fill = BrushHex("#0F172A") };
                    Canvas.SetLeft(gL, 14); Canvas.SetTop(gL, 21);
                    Rectangle gR = new Rectangle { Width = 9, Height = 5, RadiusX = 1.5, RadiusY = 1.5, Fill = BrushHex("#0F172A") };
                    Canvas.SetLeft(gR, 25); Canvas.SetTop(gR, 21);
                    _mascotVectorCanvas.Children.Add(gL);
                    _mascotVectorCanvas.Children.Add(gR);
                }
                else
                {
                    Ellipse eL = new Ellipse { Width = 4, Height = phase == "sleep" ? 1.5 : 4, Fill = BrushHex("#1E293B") };
                    Canvas.SetLeft(eL, 17); Canvas.SetTop(eL, 23);
                    Ellipse eR = new Ellipse { Width = 4, Height = phase == "sleep" ? 1.5 : 4, Fill = BrushHex("#1E293B") };
                    Canvas.SetLeft(eR, 27); Canvas.SetTop(eR, 23);
                    _mascotVectorCanvas.Children.Add(eL);
                    _mascotVectorCanvas.Children.Add(eR);
                }

                // 交替拍爪子
                double pyL = pawPhase == "1" ? 37 : 34;
                double pyR = pawPhase == "1" ? 34 : 37;
                Ellipse pawL = new Ellipse { Width = 8, Height = 8, Fill = Brushes.White, Stroke = BrushHex("#FDA4AF"), StrokeThickness = 1.5 };
                Canvas.SetLeft(pawL, 12); Canvas.SetTop(pawL, pyL);
                Ellipse pawR = new Ellipse { Width = 8, Height = 8, Fill = Brushes.White, Stroke = BrushHex("#FDA4AF"), StrokeThickness = 1.5 };
                Canvas.SetLeft(pawR, 28); Canvas.SetTop(pawR, pyR);
                _mascotVectorCanvas.Children.Add(pawL);
                _mascotVectorCanvas.Children.Add(pawR);
                return;
            }

            if (skin == "capy")
            {
                Ellipse orange = new Ellipse { Width = 9, Height = 8, Fill = BrushHex("#F97316") };
                Canvas.SetLeft(orange, 19.5); Canvas.SetTop(orange, 5);
                Rectangle body = new Rectangle { Width = 30, Height = 26, RadiusX = 12, RadiusY = 12, Fill = BrushHex("#B45309"), Stroke = BrushHex("#78350F"), StrokeThickness = 1.8 };
                Canvas.SetLeft(body, 9); Canvas.SetTop(body, 13);
                Line eyeL = new Line { X1 = 15, Y1 = 23, X2 = 20, Y2 = 23, Stroke = BrushHex("#292524"), StrokeThickness = 2.2 };
                Line eyeR = new Line { X1 = 28, Y1 = 23, X2 = 33, Y2 = 23, Stroke = BrushHex("#292524"), StrokeThickness = 2.2 };
                _mascotVectorCanvas.Children.Add(orange);
                _mascotVectorCanvas.Children.Add(body);
                _mascotVectorCanvas.Children.Add(eyeL);
                _mascotVectorCanvas.Children.Add(eyeR);
                if (phase == "rich")
                {
                    Ellipse orange2 = new Ellipse { Width = 7, Height = 6, Fill = BrushHex("#FACC15") };
                    Canvas.SetLeft(orange2, 20.5); Canvas.SetTop(orange2, 0);
                    _mascotVectorCanvas.Children.Add(orange2);
                }
                return;
            }

            if (skin == "pixel")
            {
                string glow = phase == "rich" ? "#A3E635" : (phase == "sleep" ? "#64748B" : "#22D3EE");
                Rectangle ant = new Rectangle { Width = 4, Height = 6, Fill = BrushHex("#A855F7") };
                Canvas.SetLeft(ant, 22); Canvas.SetTop(ant, 5);
                Rectangle head = new Rectangle { Width = 32, Height = 26, RadiusX = 5, RadiusY = 5, Fill = BrushHex("#1E1B4B"), Stroke = BrushHex("#A855F7"), StrokeThickness = 2 };
                Canvas.SetLeft(head, 8); Canvas.SetTop(head, 11);
                Rectangle screen = new Rectangle { Width = 24, Height = 15, RadiusX = 3, RadiusY = 3, Fill = BrushHex("#09090B") };
                Canvas.SetLeft(screen, 12); Canvas.SetTop(screen, 16);
                TextBlock face = new TextBlock
                {
                    Text = phase == "sleep" ? "- -" : (phase == "rich" ? "¥ ¥" : "^ ^"),
                    Foreground = BrushHex(glow),
                    FontFamily = new FontFamily("Consolas"),
                    FontSize = 10,
                    FontWeight = FontWeights.Bold
                };
                Canvas.SetLeft(face, 15); Canvas.SetTop(face, 17);
                _mascotVectorCanvas.Children.Add(ant);
                _mascotVectorCanvas.Children.Add(head);
                _mascotVectorCanvas.Children.Add(screen);
                _mascotVectorCanvas.Children.Add(face);
                return;
            }

            // 默认蓝鲸大肥鱼占位图标
            System.Windows.Shapes.Path whaleBody = new System.Windows.Shapes.Path
            {
                Data = Geometry.Parse("M 7,26 C 7,15 15,9 25,9 C 35,9 41,16 41,25 C 41,28 45,28 47,26 C 47,32 43,35 38,34 C 35,38 29,40 23,40 C 13,40 7,34 7,26 Z"),
                Fill = BrushHex("#38BDF8"),
                Stroke = BrushHex("#0284C7"),
                StrokeThickness = 1.8
            };
            _mascotVectorCanvas.Children.Add(whaleBody);
            if (phase == "rich")
            {
                Polygon crown = new Polygon { Points = PointCollection.Parse("17,10 20,3 24,8 28,3 31,10"), Fill = BrushHex("#FBBF24") };
                _mascotVectorCanvas.Children.Add(crown);
            }
            Ellipse weL = new Ellipse { Width = 4, Height = phase == "sleep" ? 1.5 : 4, Fill = BrushHex("#0F172A") };
            Canvas.SetLeft(weL, 16); Canvas.SetTop(weL, 22);
            Ellipse weR = new Ellipse { Width = 4, Height = phase == "sleep" ? 1.5 : 4, Fill = BrushHex("#0F172A") };
            Canvas.SetLeft(weR, 28); Canvas.SetTop(weR, 22);
            _mascotVectorCanvas.Children.Add(weL);
            _mascotVectorCanvas.Children.Add(weR);
        }

        private void ApplySkinThemePalette(bool isRich)
        {
            if (_skin == "chatgpt")
            {
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(245, 6, 78, 59), Color.FromArgb(245, 15, 23, 42), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#FBBF24") : BrushHex("#34D399");
                _subStatusText.Foreground = BrushHex("#D1FAE5");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 6, 78, 59));
                _speechBubbleBorder.BorderBrush = BrushHex("#34D399");
                _speechBubbleText.Foreground = BrushHex("#ECFDF5");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(52, 211, 153), Color.FromRgb(251, 191, 36), 0.0);
            }
            else if (_skin == "claude")
            {
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(245, 67, 20, 7), Color.FromArgb(245, 41, 37, 36), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#FBBF24") : BrushHex("#FB923C");
                _subStatusText.Foreground = BrushHex("#FED7AA");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 67, 20, 7));
                _speechBubbleBorder.BorderBrush = BrushHex("#FB923C");
                _speechBubbleText.Foreground = BrushHex("#FFEDD5");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(249, 115, 22), Color.FromRgb(251, 191, 36), 0.0);
            }
            else if (_skin == "gemini")
            {
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(246, 46, 16, 101), Color.FromArgb(246, 30, 27, 75), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#22D3EE") : BrushHex("#C084FC");
                _subStatusText.Foreground = BrushHex("#E9D5FF");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 46, 16, 101));
                _speechBubbleBorder.BorderBrush = BrushHex("#C084FC");
                _speechBubbleText.Foreground = BrushHex("#F3E8FF");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(192, 132, 252), Color.FromRgb(34, 211, 238), 0.0);
            }
            else if (_skin == "kimi")
            {
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(245, 15, 23, 42), Color.FromArgb(245, 51, 65, 85), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#FBBF24") : BrushHex("#94A3B8");
                _subStatusText.Foreground = BrushHex("#E2E8F0");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 30, 41, 59));
                _speechBubbleBorder.BorderBrush = BrushHex("#94A3B8");
                _speechBubbleText.Foreground = BrushHex("#F8FAFC");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(148, 163, 184), Color.FromRgb(250, 204, 21), 0.0);
            }
            else if (_skin == "qwen")
            {
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(245, 22, 78, 99), Color.FromArgb(245, 29, 78, 216), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#FBBF24") : BrushHex("#38BDF8");
                _subStatusText.Foreground = BrushHex("#E0F2FE");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 22, 78, 99));
                _speechBubbleBorder.BorderBrush = BrushHex("#38BDF8");
                _speechBubbleText.Foreground = BrushHex("#F0F9FF");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(56, 189, 248), Color.FromRgb(251, 191, 36), 0.0);
            }
            else if (_skin == "glm")
            {
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(246, 24, 24, 27), Color.FromArgb(246, 76, 29, 149), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#FBBF24") : BrushHex("#A78BFA");
                _subStatusText.Foreground = BrushHex("#EDE9FE");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 24, 24, 27));
                _speechBubbleBorder.BorderBrush = BrushHex("#A78BFA");
                _speechBubbleText.Foreground = BrushHex("#F5F3FF");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(167, 139, 250), Color.FromRgb(251, 191, 36), 0.0);
            }
            else
            {
                // deepseek 深海冰透蓝
                _outerBorder.Background = new LinearGradientBrush(Color.FromArgb(244, 15, 23, 42), Color.FromArgb(244, 30, 58, 138), 0.0);
                _outerBorder.BorderBrush = isRich ? BrushHex("#FBBF24") : BrushHex("#60A5FA");
                _subStatusText.Foreground = BrushHex("#E2E8F0");
                _speechBubbleBorder.Background = new SolidColorBrush(Color.FromArgb(242, 15, 23, 42));
                _speechBubbleBorder.BorderBrush = BrushHex("#60A5FA");
                _speechBubbleText.Foreground = BrushHex("#E0F2FE");
                _progressFill.Background = new LinearGradientBrush(Color.FromRgb(56, 189, 248), Color.FromRgb(251, 191, 36), 0.0);
            }
        }

        private string GetSpeechQuoteText(string phase)
        {
            if (_customQuotes.ContainsKey(phase) && !string.IsNullOrWhiteSpace(_customQuotes[phase]))
            {
                return _customQuotes[phase];
            }
            if (_skin == "chatgpt")
            {
                if (phase == "sleep") return "龙娘待机中... 打卡后开启今日算薪任务~";
                if (phase == "rich") return "🐉 龙娘欢呼！班次完成啦！";
                return "全速运转中⚡ 班次进度持续更新。";
            }
            if (_skin == "claude")
            {
                if (phase == "sleep") return "翻书休息中... 今天尚未打卡，暂不计费哦~";
                if (phase == "rich") return "☀️ 本班次的工资已经记好啦！";
                return "正在核对你的计薪进度📚";
            }
            if (_skin == "gemini")
            {
                if (phase == "sleep") return "喵呜~ 星星猫娘待机中，打卡后开始跳钱！";
                if (phase == "rich") return "🌟 今天的班次完成喵！";
                return "猫爪哒哒哒✨ 正在计薪。";
            }
            if (_skin == "kimi")
            {
                if (phase == "sleep") return "月光安静陪伴中🌙 打卡后开始计算今日收入~";
                if (phase == "rich") return "🌙 班次完成，收工啦！";
                return "月光陪你专注工作中。";
            }
            if (_skin == "qwen")
            {
                if (phase == "sleep") return "轻摇折扇休息中🪭 打卡后开启今日算薪~";
                if (phase == "rich") return "🪭 折扇轻展，班次完成！";
                return "有条不紊工作中。";
            }
            if (_skin == "glm")
            {
                if (phase == "sleep") return "狐狸女仆闭目养神中🦊 打卡后开工~";
                if (phase == "rich") return "🦊 小狐狸欢呼！班次完成啦！";
                return "摇尾巴努力工作中。";
            }
            // deepseek
            if (phase == "sleep") return "呼呼 Zzz... 还没打卡喂白饭，先休息不跳钱~";
            if (phase == "rich") return "本班次计薪已完成，休息一下吧！";
            return "工作中，今天的工资正在累计。";
        }

        private static SolidColorBrush BrushHex(string hex)
        {
            return (SolidColorBrush)new BrushConverter().ConvertFromString(hex);
        }

        private void UpdateMascotVisualForPhase(string phase)
        {
            _currentPhase = phase;
            string customPath = ResolveMascotFilePath(phase);
            if (!string.IsNullOrEmpty(customPath))
            {
                if (_activeMascotPath != customPath)
                {
                    _activeMascotPath = customPath;
                    _currentAnim = LoadOrGetAnimation(customPath);
                    _currentGifFrameIdx = 0;
                    _lastGifStepUtc = DateTime.UtcNow;
                    if (_currentAnim != null && _currentAnim.Frames.Count > 0)
                    {
                        _mascotImageCtrl.Source = _currentAnim.Frames[0];
                    }
                }
                _mascotImageCtrl.Visibility = Visibility.Visible;
                _mascotVectorCanvas.Visibility = Visibility.Collapsed;
                return;
            }

            _activeMascotPath = "";
            _currentAnim = null;

            if (phase != "boss")
            {
                BitmapSource[][] sheet = LoadOrGetSpriteSheet(_skin);
                if (sheet != null)
                {
                    if (_mascotImageCtrl.Source == null && sheet[6][0] != null)
                    {
                        _mascotImageCtrl.Source = sheet[6][0];
                    }
                    _mascotImageCtrl.Visibility = Visibility.Visible;
                    _mascotVectorCanvas.Visibility = Visibility.Collapsed;
                    return;
                }
            }

            _mascotImageCtrl.Visibility = Visibility.Collapsed;
            _mascotVectorCanvas.Visibility = Visibility.Visible;
            RenderBuiltInVectorMascot(_skin, phase);
        }

        private void UpdateLiveDisplay()
        {
            double spanSec = Math.Max(60, _workEndSec - _workStartSec);
            double midSec = _workStartSec + spanSec / 2.0;

            double targetWage = _fullDayWage;
            double activeStart = _workStartSec;
            double activeEnd = _workEndSec;

            if (_todayAM && !_todayPM)
            {
                targetWage = _halfDayWage;
                activeStart = _workStartSec;
                activeEnd = midSec;
            }
            else if (!_todayAM && _todayPM)
            {
                targetWage = _halfDayWage;
                activeStart = midSec;
                activeEnd = _workEndSec;
            }

            double activeSpan = Math.Max(60, activeEnd - activeStart);

            DateTime now = GetCurrentTime();
            double nowSec = now.Hour * 3600 + now.Minute * 60 + now.Second + now.Millisecond / 1000.0;

            double earned = 0;
            double progressRatio = 0;
            bool isFinished = false;
            bool isBeforeWork = false;

            if (_demoMode)
            {
                double demoTarget = _todayHasPunch ? targetWage : _fullDayWage;
                double baseStart = Math.Max(0, demoTarget - 4.5);
                double elapsed = (DateTime.UtcNow - _demoStartUtc).TotalSeconds;
                double demoSpan = Math.Max(20, demoTarget - baseStart);
                earned = baseStart + ((elapsed * 0.85) % (demoSpan + 5));
                if (earned > demoTarget) earned = demoTarget;
                progressRatio = demoTarget > 0 ? (earned / demoTarget) : 0;
                _btnDemo.Content = "⏹";
            }
            else
            {
                _btnDemo.Content = "▶";
                if (!_todayHasPunch)
                {
                    earned = 0;
                    progressRatio = 0;
                }
                else if (nowSec < activeStart)
                {
                    isBeforeWork = true;
                    earned = 0;
                    progressRatio = 0;
                }
                else if (nowSec >= activeEnd)
                {
                    isFinished = true;
                    earned = targetWage;
                    progressRatio = 1.0;
                }
                else
                {
                    progressRatio = Math.Min(1.0, Math.Max(0.0, (nowSec - activeStart) / activeSpan));
                    earned = progressRatio * targetWage;
                }
            }

            bool isRich = (_todayHasPunch || _demoMode) && progressRatio >= 1.0 && !_privacyMode;
            ApplySkinThemePalette(isRich);

            string phase = "sleep";
            if (_privacyMode) phase = "boss";
            else if (_todayHasPunch || _demoMode) phase = isRich ? "rich" : "work";

            UpdateMascotVisualForPhase(phase);

            // 更新头顶气泡显示（点击人偶时优先展示互动提示）
            if (_privacyMode) { _bookUntilUtc = DateTime.MinValue; _bookText = ""; }
            if (!_privacyMode && DateTime.UtcNow < _bookUntilUtc)
            {
                _speechBubbleText.Text = _bookText;
                _speechBubbleBorder.Visibility = Visibility.Visible;
            }
            else if (_privacyMode || (!_showSpeechBubble && DateTime.UtcNow >= _interactUntilUtc))
            {
                _speechBubbleBorder.Visibility = Visibility.Collapsed;
            }
            else if (DateTime.UtcNow < _interactUntilUtc && !string.IsNullOrEmpty(_interactQuote))
            {
                _speechBubbleText.Text = _interactQuote;
                _speechBubbleBorder.Visibility = Visibility.Visible;
            }
            else
            {
                _speechBubbleText.Text = GetSpeechQuoteText(phase);
                _speechBubbleBorder.Visibility = Visibility.Visible;
            }

            double maxBarWidth = 235;
            _progressFill.Width = maxBarWidth * Math.Min(1.0, Math.Max(0.0, progressRatio));

            SolidColorBrush primaryMoneyBrush = isRich
                ? BrushHex("#FBBF24")
                : (_skin == "chatgpt" ? BrushHex("#34D399") : (_skin == "claude" ? BrushHex("#FB923C") : (_skin == "gemini" ? BrushHex("#C084FC") : BrushHex("#38BDF8"))));

            if (_privacyMode)
            {
                _moneyText.Text = string.Format("{0:0.0}%", progressRatio * 100);
                _moneyText.Foreground = BrushHex("#93C5FD");
                _tagPill.Background = new SolidColorBrush(Color.FromArgb(40, 148, 163, 184));
                _tagPillText.Text = "⏳ 专注模式";
                _tagPillText.Foreground = BrushHex("#CBD5E1");

                if (!_todayHasPunch && !_demoMode)
                {
                    _subStatusText.Text = "今日休息 / 待打卡";
                }
                else
                {
                    int rem = Math.Max(0, (int)Math.Floor(activeEnd - nowSec));
                    string countdown = isFinished
                        ? "当前班次已完成"
                        : string.Format("剩余 {0:00}:{1:00}:{2:00}", rem / 3600, (rem % 3600) / 60, rem % 60);
                    _subStatusText.Text = "今日进度推进中 · " + countdown;
                }
                return;
            }

            if (!_todayHasPunch && !_demoMode)
            {
                _moneyText.Text = "¥0.000";
                _moneyText.Foreground = BrushHex("#94A3B8");
                _tagPill.Background = new SolidColorBrush(Color.FromArgb(40, 148, 163, 184));
                _tagPillText.Text = "☕ 未打卡";
                _tagPillText.Foreground = BrushHex("#94A3B8");
                _subStatusText.Text = "今日未打卡 · 双击展开打卡后开始跳钱";
                return;
            }

            _moneyText.Text = "¥" + earned.ToString("0.000");
            _moneyText.Foreground = primaryMoneyBrush;

            if (isRich)
            {
                _tagPill.Background = new SolidColorBrush(Color.FromArgb(55, 245, 158, 11));
                _tagPillText.Text = "✓ 已完成";
                _tagPillText.Foreground = BrushHex("#FDE68A");

                string suffix = (_todayAM && !_todayPM && isFinished && nowSec < _workEndSec && !_demoMode)
                    ? " · 上午已完成"
                    : "";
                _subStatusText.Text = string.Format("班次工资 ¥{0:0.##}{1}", targetWage, suffix);
            }
            else if (isBeforeWork)
            {
                int waitMin = (int)Math.Ceiling((activeStart - nowSec) / 60.0);
                _tagPill.Background = new SolidColorBrush(Color.FromArgb(45, 56, 189, 248));
                _tagPillText.Text = "🌅 待开班";
                _tagPillText.Foreground = primaryMoneyBrush;
                _subStatusText.Text = string.Format("已打卡 · 距开班还有 {0} 分钟", waitMin);
            }
            else
            {
                _tagPill.Background = new SolidColorBrush(Color.FromArgb(45, 56, 189, 248));
                _tagPillText.Text = string.Format("进度 {0:0.0}%", progressRatio * 100);
                _tagPillText.Foreground = primaryMoneyBrush;
                _subStatusText.Text = string.Format("计薪中 · 班次工资 ¥{0:0.##}", targetWage);
            }
        }
    }
}
