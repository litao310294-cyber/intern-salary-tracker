using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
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
using System.Windows.Threading;

namespace SalaryTrackerLauncher
{
    static class Program
    {
        [STAThread]
        static void Main(string[] args)
        {
            string appDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\', '/');
            bool isWidgetMode = false;
            bool startInDemo = false;

            if (args != null)
            {
                foreach (string a in args)
                {
                    if (string.Equals(a, "--widget", StringComparison.OrdinalIgnoreCase)) isWidgetMode = true;
                    if (string.Equals(a, "--demo", StringComparison.OrdinalIgnoreCase)) startInDemo = true;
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

            OpenMainCalendarApp(appDir);
        }

        public static void OpenMainCalendarApp(string appDir)
        {
            string serverScript = Path.Combine(appDir, "server.js");
            string dataDir = Path.Combine(appDir, "data");
            string runtimeFile = Path.Combine(dataDir, ".runtime.json");

            if (!File.Exists(serverScript))
            {
                System.Windows.MessageBox.Show(
                    "未找到核心服务文件 server.js，请确认程序目录完整。\n路径：" + serverScript,
                    "考勤算薪助手", MessageBoxButton.OK, MessageBoxImage.Error);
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

            if (activePort <= 0) activePort = 17525;
            LaunchStandaloneWindow("http://127.0.0.1:" + activePort + "/", dataDir);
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
                        return sr.ReadToEnd().Contains("salary-tracker");
                    }
                }
            }
            catch { return false; }
        }

        static string FindNodeExecutable()
        {
            string[] candidates = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "nodejs", "node.exe"),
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
                    string p = Path.Combine(dir.Trim(), "node.exe");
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
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Microsoft\Edge\Application\msedge.exe"),
                @"C:\Program Files\Google\Chrome\Application\chrome.exe",
                @"C:\Program Files (x86)\Google\Chrome\Application\chrome.exe",
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), @"Google\Chrome\Application\chrome.exe")
            };

            string profileDir = Path.Combine(dataDir, ".window_profile");
            foreach (string browser in browsers)
            {
                if (File.Exists(browser))
                {
                    string args = string.Format(
                        "--app={0} --window-size=1340,900 --user-data-dir=\"{1}\" --no-first-run --no-default-browser-check --disable-features=msEdgeSidebarV2",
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

    // 原生 WPF 无边框置顶「类输入法状态条」实时按秒跳钱小胶囊
    public class FloatingCapsuleWindow : Window
    {
        [DllImport("user32.dll")]
        private static extern bool RegisterHotKey(IntPtr hWnd, int id, uint fsModifiers, uint vk);

        [DllImport("user32.dll")]
        private static extern bool UnregisterHotKey(IntPtr hWnd, int id);

        private const int HOTKEY_ID_PRIVACY = 9527;
        private const uint MOD_ALT = 0x0001;
        private const uint VK_H = 0x48;

        private readonly string _appDir;
        private readonly string _recordsFile;
        private readonly string _posFile;
        private DateTime _lastRecordsWriteUtc = DateTime.MinValue;

        // 配置参数（自动与 records.json 实时同步）
        private double _fullDayWage = 200.0;
        private double _halfDayWage = 100.0;
        private int _workStartSec = 9 * 3600;
        private int _workEndSec = 18 * 3600;
        private string _timezoneMode = "UTC+8";
        private double _todayCost = 51.0;
        private bool _todayOnlyPM = false;
        private bool _todayHasPunch = false;
        private double _todaySettledWage = 200.0;

        private bool _privacyMode = false;
        private bool _demoMode = false;
        private DateTime _demoStartUtc = DateTime.UtcNow;

        private Border _outerBorder;
        private TextBlock _statusIconText;
        private TextBlock _moneyText;
        private TextBlock _subStatusText;
        private Border _progressFill;
        private Button _btnDemo;
        private Button _btnPrivacy;

        public FloatingCapsuleWindow(string appDir, bool startInDemo)
        {
            _appDir = appDir;
            _recordsFile = Path.Combine(appDir, "data", "records.json");
            _posFile = Path.Combine(appDir, "data", ".widget_pos.txt");
            _demoMode = startInDemo;
            _demoStartUtc = DateTime.UtcNow;

            Title = "考勤算薪悬浮条";
            WindowStyle = WindowStyle.None;
            AllowsTransparency = true;
            Background = Brushes.Transparent;
            Topmost = true;
            ShowInTaskbar = false;
            ResizeMode = ResizeMode.NoResize;
            SizeToContent = SizeToContent.WidthAndHeight;

            BuildCapsuleUI();
            RestoreWidgetPosition();
            ReloadRecordsIfChanged(true);

            MouseLeftButtonDown += OnCapsuleMouseDown;
            Loaded += OnWindowLoaded;
            Closed += OnWindowClosed;

            DispatcherTimer tickTimer = new DispatcherTimer
            {
                Interval = TimeSpan.FromMilliseconds(100)
            };
            tickTimer.Tick += (s, e) => UpdateLiveDisplay();
            tickTimer.Start();

            DispatcherTimer syncTimer = new DispatcherTimer
            {
                Interval = TimeSpan.FromSeconds(1.5)
            };
            syncTimer.Tick += (s, e) => ReloadRecordsIfChanged(false);
            syncTimer.Start();

            UpdateLiveDisplay();
        }

        private void BuildCapsuleUI()
        {
            Grid rootWrap = new Grid { Margin = new Thickness(10) };

            LinearGradientBrush bgBrush = new LinearGradientBrush(
                Color.FromArgb(242, 15, 23, 42),
                Color.FromArgb(242, 30, 41, 59),
                0.0);

            _outerBorder = new Border
            {
                Background = bgBrush,
                CornerRadius = new CornerRadius(23),
                BorderThickness = new Thickness(1.2),
                BorderBrush = new SolidColorBrush(Color.FromArgb(120, 52, 211, 153)),
                Padding = new Thickness(14, 7, 10, 9),
                MinWidth = 350,
                Effect = new DropShadowEffect
                {
                    BlurRadius = 14,
                    ShadowDepth = 3,
                    Opacity = 0.38,
                    Color = Colors.Black
                },
                ToolTip = "按住左键任意拖拽位置 · 双击展开完整考勤日历 · Alt+H 老板键隐藏金额"
            };

            Grid contentGrid = new Grid();
            contentGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });
            contentGrid.RowDefinitions.Add(new RowDefinition { Height = GridLength.Auto });

            StackPanel mainRow = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                VerticalAlignment = VerticalAlignment.Center
            };

            _statusIconText = new TextBlock
            {
                Text = "⚡",
                FontSize = 14,
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(0, 0, 6, 0)
            };

            _moneyText = new TextBlock
            {
                Text = "¥0.000",
                FontFamily = new FontFamily("Consolas, Microsoft YaHei UI"),
                FontSize = 17,
                FontWeight = FontWeights.ExtraBold,
                Foreground = new SolidColorBrush(Color.FromRgb(52, 211, 153)),
                VerticalAlignment = VerticalAlignment.Center,
                MinWidth = 88
            };

            _subStatusText = new TextBlock
            {
                Text = "搬砖计算中...",
                FontFamily = new FontFamily("Microsoft YaHei UI"),
                FontSize = 11.5,
                FontWeight = FontWeights.SemiBold,
                Foreground = new SolidColorBrush(Color.FromRgb(226, 232, 240)),
                VerticalAlignment = VerticalAlignment.Center,
                Margin = new Thickness(8, 0, 10, 0)
            };

            StackPanel btnRow = new StackPanel
            {
                Orientation = Orientation.Horizontal,
                VerticalAlignment = VerticalAlignment.Center
            };

            _btnDemo = CreateMiniActionButton("▶", "切换演示跳钱预览（方便下班时间拍视频）");
            _btnDemo.Click += (s, e) =>
            {
                _demoMode = !_demoMode;
                _demoStartUtc = DateTime.UtcNow;
                UpdateLiveDisplay();
            };

            _btnPrivacy = CreateMiniActionButton("👁", "老板键：隐藏/显示金额（全局快捷键 Alt+H）");
            _btnPrivacy.Click += (s, e) =>
            {
                _privacyMode = !_privacyMode;
                UpdateLiveDisplay();
            };

            Button btnExpand = CreateMiniActionButton("📅", "展开完整中式考勤算薪日历");
            btnExpand.Click += (s, e) => Program.OpenMainCalendarApp(_appDir);

            Button btnClose = CreateMiniActionButton("✕", "关闭桌面悬浮条");
            btnClose.Click += (s, e) => Close();

            btnRow.Children.Add(_btnDemo);
            btnRow.Children.Add(_btnPrivacy);
            btnRow.Children.Add(btnExpand);
            btnRow.Children.Add(btnClose);

            mainRow.Children.Add(_statusIconText);
            mainRow.Children.Add(_moneyText);
            mainRow.Children.Add(_subStatusText);
            mainRow.Children.Add(btnRow);

            // 底部微缩进度条
            Border progressTrack = new Border
            {
                Height = 3.5,
                CornerRadius = new CornerRadius(2),
                Background = new SolidColorBrush(Color.FromArgb(45, 255, 255, 255)),
                Margin = new Thickness(2, 5, 2, 0),
                HorizontalAlignment = HorizontalAlignment.Stretch
            };

            _progressFill = new Border
            {
                Height = 3.5,
                CornerRadius = new CornerRadius(2),
                HorizontalAlignment = HorizontalAlignment.Left,
                Width = 0,
                Background = new LinearGradientBrush(
                    Color.FromRgb(16, 185, 129),
                    Color.FromRgb(251, 191, 36),
                    0.0)
            };
            progressTrack.Child = _progressFill;

            Grid.SetRow(mainRow, 0);
            Grid.SetRow(progressTrack, 1);
            contentGrid.Children.Add(mainRow);
            contentGrid.Children.Add(progressTrack);

            _outerBorder.Child = contentGrid;
            rootWrap.Children.Add(_outerBorder);
            Content = rootWrap;
        }

        private Button CreateMiniActionButton(string label, string tooltip)
        {
            Button btn = new Button
            {
                Content = label,
                ToolTip = tooltip,
                Cursor = Cursors.Hand,
                Width = 23,
                Height = 23,
                Margin = new Thickness(2, 0, 0, 0),
                FontSize = 11,
                Foreground = new SolidColorBrush(Color.FromRgb(203, 213, 225)),
                Background = new SolidColorBrush(Color.FromArgb(28, 255, 255, 255)),
                BorderThickness = new Thickness(0)
            };

            // 自定义无系统默认白框的圆角按钮模板
            FrameworkElementFactory borderFactory = new FrameworkElementFactory(typeof(Border));
            borderFactory.SetValue(Border.CornerRadiusProperty, new CornerRadius(11));
            borderFactory.SetValue(Border.BackgroundProperty, new TemplateBindingExtension(Button.BackgroundProperty));
            FrameworkElementFactory contentFactory = new FrameworkElementFactory(typeof(ContentPresenter));
            contentFactory.SetValue(ContentPresenter.HorizontalAlignmentProperty, HorizontalAlignment.Center);
            contentFactory.SetValue(ContentPresenter.VerticalAlignmentProperty, VerticalAlignment.Center);
            borderFactory.AppendChild(contentFactory);

            ControlTemplate template = new ControlTemplate(typeof(Button))
            {
                VisualTree = borderFactory
            };
            btn.Template = template;

            btn.MouseEnter += (s, e) => btn.Background = new SolidColorBrush(Color.FromArgb(70, 255, 255, 255));
            btn.MouseLeave += (s, e) => btn.Background = new SolidColorBrush(Color.FromArgb(28, 255, 255, 255));
            return btn;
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
            Left = workArea.Right - 430;
            Top = workArea.Bottom - 95;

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
                            if (x >= 0 && x <= workArea.Right - 120 && y >= 0 && y <= workArea.Bottom - 40)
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
                string dir = Path.GetDirectoryName(_posFile);
                if (!Directory.Exists(dir)) Directory.CreateDirectory(dir);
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
            if (int.TryParse(p[0], out h) && int.TryParse(p[1], out m))
            {
                return h * 3600 + m * 60;
            }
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
                if (!File.Exists(_recordsFile)) return;
                DateTime wt = File.GetLastWriteTimeUtc(_recordsFile);
                if (!force && wt == _lastRecordsWriteUtc) return;
                _lastRecordsWriteUtc = wt;

                string raw = File.ReadAllText(_recordsFile, Encoding.UTF8);
                JavaScriptSerializer ser = new JavaScriptSerializer();
                Dictionary<string, object> root = ser.Deserialize<Dictionary<string, object>>(raw);
                if (root == null) return;

                double defB = 10, defL = 20, defD = 15, defT = 6;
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

                    defB = ToDouble(s.ContainsKey("defaultBreakfast") ? s["defaultBreakfast"] : null, 10);
                    defL = ToDouble(s.ContainsKey("defaultLunch") ? s["defaultLunch"] : null, 20);
                    defD = ToDouble(s.ContainsKey("defaultDinner") ? s["defaultDinner"] : null, 15);
                    defT = ToDouble(s.ContainsKey("defaultTransport") ? s["defaultTransport"] : null, 6);
                }

                double defaultSum = defB + defL + defD + defT;
                string todayKey = GetCurrentTime().ToString("yyyy-MM-dd");
                _todayHasPunch = false;
                _todayOnlyPM = false;
                _todayCost = defaultSum;
                _todaySettledWage = _fullDayWage;

                if (root.ContainsKey("records") && root["records"] is Dictionary<string, object>)
                {
                    var recs = (Dictionary<string, object>)root["records"];
                    if (recs.ContainsKey(todayKey) && recs[todayKey] is Dictionary<string, object>)
                    {
                        var r = (Dictionary<string, object>)recs[todayKey];
                        bool am = r.ContainsKey("am") && Convert.ToBoolean(r["am"]);
                        bool pm = r.ContainsKey("pm") && Convert.ToBoolean(r["pm"]);
                        _todayHasPunch = am || pm;
                        _todayOnlyPM = !am && pm;

                        if (am && pm) _todaySettledWage = _fullDayWage;
                        else if (am || pm) _todaySettledWage = _halfDayWage;

                        if (_todayHasPunch)
                        {
                            double b = ToDouble(r.ContainsKey("breakfast") ? r["breakfast"] : null, 0);
                            double l = ToDouble(r.ContainsKey("lunch") ? r["lunch"] : null, 0);
                            double d = ToDouble(r.ContainsKey("dinner") ? r["dinner"] : null, 0);
                            double t = ToDouble(r.ContainsKey("transport") ? r["transport"] : null, 0);
                            _todayCost = b + l + d + t;
                        }
                    }
                }
            }
            catch { }
        }

        private void UpdateLiveDisplay()
        {
            double spanSec = Math.Max(60, _workEndSec - _workStartSec);
            double targetWage = _todayOnlyPM ? _halfDayWage : _fullDayWage;
            double activeStart = _todayOnlyPM ? (_workStartSec + spanSec / 2.0) : _workStartSec;
            double activeSpan = _todayOnlyPM ? (spanSec / 2.0) : spanSec;

            DateTime now = GetCurrentTime();
            double nowSec = now.Hour * 3600 + now.Minute * 60 + now.Second + now.Millisecond / 1000.0;

            double earned = 0;
            double progressRatio = 0;
            bool isOffWork = false;
            bool isBeforeWork = false;

            if (_demoMode)
            {
                double baseStart = Math.Max(0, _todayCost - 4.5);
                double elapsed = (DateTime.UtcNow - _demoStartUtc).TotalSeconds;
                double demoSpan = Math.Max(20, targetWage - baseStart);
                earned = baseStart + ((elapsed * 0.85) % (demoSpan + 5));
                if (earned > targetWage) earned = targetWage;
                progressRatio = targetWage > 0 ? (earned / targetWage) : 0;
                _btnDemo.Content = "⏹";
            }
            else
            {
                _btnDemo.Content = "▶";
                if (nowSec < activeStart)
                {
                    isBeforeWork = true;
                    earned = 0;
                    progressRatio = 0;
                }
                else if (nowSec >= _workEndSec)
                {
                    isOffWork = true;
                    earned = _todayHasPunch ? _todaySettledWage : targetWage;
                    progressRatio = 1.0;
                }
                else
                {
                    progressRatio = Math.Min(1.0, Math.Max(0.0, (nowSec - activeStart) / activeSpan));
                    earned = progressRatio * targetWage;
                }
            }

            double maxBarWidth = Math.Max(180, _outerBorder.ActualWidth - 28);
            _progressFill.Width = maxBarWidth * Math.Min(1.0, Math.Max(0.0, progressRatio));

            if (_privacyMode)
            {
                _statusIconText.Text = "⏳";
                _moneyText.Text = string.Format("{0:0.0}%", progressRatio * 100);
                _moneyText.Foreground = new SolidColorBrush(Color.FromRgb(147, 197, 253));
                int rem = Math.Max(0, (int)Math.Floor(_workEndSec - nowSec));
                string countdown = isOffWork
                    ? "今日工作已完成"
                    : string.Format("距下班 {0:00}:{1:00}:{2:00}", rem / 3600, (rem % 3600) / 60, rem % 60);
                _subStatusText.Text = "专注工作中 · " + countdown;
                _outerBorder.BorderBrush = new SolidColorBrush(Color.FromArgb(110, 148, 163, 184));
                return;
            }

            _moneyText.Text = "¥" + earned.ToString("0.000");

            if (_todayCost > 0 && earned >= _todayCost)
            {
                double netProfit = earned - _todayCost;
                _statusIconText.Text = _demoMode ? "🎬" : "🔥";
                _moneyText.Foreground = new SolidColorBrush(Color.FromRgb(251, 191, 36));
                _subStatusText.Text = string.Format("餐交¥{0:0.##}已回本 · 纯赚 +¥{1:0.00}", _todayCost, netProfit);
                _outerBorder.BorderBrush = new SolidColorBrush(Color.FromArgb(170, 251, 191, 36));
            }
            else if (isBeforeWork)
            {
                int waitMin = (int)Math.Ceiling((activeStart - nowSec) / 60.0);
                _statusIconText.Text = "🌅";
                _moneyText.Foreground = new SolidColorBrush(Color.FromRgb(52, 211, 153));
                _subStatusText.Text = string.Format("距上班 {0} 分钟（点 ▶ 可预览跳钱）", waitMin);
                _outerBorder.BorderBrush = new SolidColorBrush(Color.FromArgb(110, 52, 211, 153));
            }
            else
            {
                double diff = Math.Max(0, _todayCost - earned);
                _statusIconText.Text = _demoMode ? "🎬" : "⚡";
                _moneyText.Foreground = new SolidColorBrush(Color.FromRgb(52, 211, 153));
                _subStatusText.Text = string.Format("差 ¥{0:0.00} 赚回今日餐交(¥{1:0.##})", diff, _todayCost);
                _outerBorder.BorderBrush = new SolidColorBrush(Color.FromArgb(120, 52, 211, 153));
            }
        }
    }
}
