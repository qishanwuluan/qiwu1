using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.NetworkInformation;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

static class Program
{
    internal const string BaseUrl = "http://127.0.0.1:18857";
    internal const string IdUrl = "http://127.0.0.1:18857/id";
    internal static string AppTitle = "失乐园后 1.0";
    internal static string AppDir;
    internal static bool StartedServer = false;

    internal static bool HasLocalChatModel()
    {
        try
        {
            return File.Exists(Path.Combine(AppDir, @"runtime\Qwen3-4B-Instruct-2507-Q4_K_M.gguf")) ||
                   File.Exists(Path.Combine(AppDir, @"runtime\Qwen3-1.7B-Q4_K_M.gguf"));
        }
        catch { return true; }
    }

    [STAThread]
    static int Main(string[] args)
    {
        AppDir = AppDomain.CurrentDomain.BaseDirectory;
        if (!HasLocalChatModel()) AppTitle = "失乐园后 1.0 轻量版";
        Application.EnableVisualStyles();
        Application.SetCompatibleTextRenderingDefault(false);

        bool forceBrowser = false;
        if (args != null)
        {
            foreach (string a in args)
            {
                if (a == "--browser") forceBrowser = true;
            }
        }

        string py = Path.Combine(AppDir, @"voice\python\python.exe");
        string launcher = Path.Combine(AppDir, "launch.py");
        if (!File.Exists(py) || !File.Exists(launcher))
        {
            MessageBox.Show(
                "找不到《失乐园后》的运行文件。\n\n请确认软件已完整安装，或重新运行安装程序。\n缺少：" +
                (File.Exists(py) ? launcher : py),
                AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }

        if (!ServerReady())
        {
            string err;
            bool started = StartServer(py, launcher, out err);
            if (!started || !WaitReady(45))
            {
                MessageBox.Show(
                    "本地服务启动失败：\n\n" + Truncate(err, 1200) +
                    "\n\n可双击安装目录里的「01_安装助手.cmd」选择 3 检查运行环境。",
                    AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
            StartedServer = true;
        }

        if (forceBrowser)
        {
            try
            {
                Process.Start(BaseUrl + "/");
                return 0;
            }
            catch (Exception ex)
            {
                MessageBox.Show("打开浏览器失败：" + ex.Message, AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Error);
                return 1;
            }
        }

        try
        {
            string userData = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                @"NightTalk\AppWindow\WebView2");
            Directory.CreateDirectory(userData);
            Application.Run(new MainForm(userData));
            return 0;
        }
        catch (Exception ex)
        {
            // 例如系统缺少 WebView2 运行时：回退到默认浏览器打开
            try { Process.Start(BaseUrl + "/"); } catch { }
            MessageBox.Show(
                "独立窗口无法启动（可能缺少 WebView2 运行时），已改用默认浏览器打开。\n\n" + ex.Message,
                AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 0;
        }
    }

    internal static string Truncate(string text, int max)
    {
        text = (text ?? "").Trim();
        if (text.Length > max) text = text.Substring(text.Length - max);
        return text;
    }

    internal static bool ServerReady()
    {
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(IdUrl);
            req.Proxy = null;
            req.Timeout = 1200;
            req.ReadWriteTimeout = 1200;
            req.KeepAlive = false;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                return resp.StatusCode == HttpStatusCode.OK && sr.ReadToEnd().Trim() == "AfterParadise-local-1.0";
            }
        }
        catch
        {
            return false;
        }
    }

    static bool WaitReady(int seconds)
    {
        DateTime end = DateTime.Now.AddSeconds(seconds);
        while (DateTime.Now < end)
        {
            if (ServerReady()) return true;
            Thread.Sleep(250);
        }
        return false;
    }

    // 从首页 HTML 中读取会话令牌（用于关闭窗口时请本地服务正常退出）
    internal static string TokenFromHome()
    {
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/");
            req.Proxy = null;
            req.Timeout = 2000;
            req.ReadWriteTimeout = 2000;
            req.KeepAlive = false;
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            using (StreamReader sr = new StreamReader(resp.GetResponseStream(), Encoding.UTF8))
            {
                string html = sr.ReadToEnd();
                Match m = Regex.Match(html, "<meta\\s+name=\"session\"\\s+content=\"([^\"]+)\"");
                if (m.Success) return m.Groups[1].Value;
            }
        }
        catch { }
        return null;
    }

    internal static bool RequestExit(string token)
    {
        try
        {
            HttpWebRequest req = (HttpWebRequest)WebRequest.Create(BaseUrl + "/api/exit");
            req.Method = "POST";
            req.Proxy = null;
            req.Timeout = 2500;
            req.ReadWriteTimeout = 2500;
            req.KeepAlive = false;
            req.ContentType = "application/json";
            req.Headers["X-Session"] = token;
            req.Headers["Origin"] = BaseUrl;
            byte[] body = Encoding.UTF8.GetBytes("{}");
            req.ContentLength = body.Length;
            using (Stream s = req.GetRequestStream()) s.Write(body, 0, body.Length);
            using (HttpWebResponse resp = (HttpWebResponse)req.GetResponse())
            {
                return resp.StatusCode == HttpStatusCode.OK;
            }
        }
        catch { return false; }
    }

    internal static bool PortListening()
    {
        try
        {
            foreach (IPEndPoint ep in IPGlobalProperties.GetIPGlobalProperties().GetActiveTcpListeners())
            {
                if (ep.Port == 18857) return true;
            }
        }
        catch { }
        return false;
    }

    // 最后手段：若本地服务在等待时间内没有退出，则只结束占用 18857 端口的 python 进程
    internal static void KillPortOwner()
    {
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo("netstat", "-ano -p tcp");
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardOutput = true;
            string output = "";
            using (Process p = Process.Start(psi))
            {
                output = p.StandardOutput.ReadToEnd();
                try { p.WaitForExit(2000); } catch { }
            }
            foreach (string raw in output.Split('\n'))
            {
                string line = raw.Trim();
                if (!line.StartsWith("TCP")) continue;
                string[] parts = line.Split(new char[] { ' ' }, StringSplitOptions.RemoveEmptyEntries);
                if (parts.Length < 5) continue;
                if (!parts[1].EndsWith(":18857") || !parts[2].EndsWith(":0")) continue;
                int pid;
                if (!int.TryParse(parts[4], out pid) || pid <= 0 || pid == Process.GetCurrentProcess().Id) continue;
                try
                {
                    Process target = Process.GetProcessById(pid);
                    if (!string.Equals(target.ProcessName, "python", StringComparison.OrdinalIgnoreCase)) return;
                    ProcessStartInfo kill = new ProcessStartInfo("taskkill", "/PID " + pid + " /T /F");
                    kill.UseShellExecute = false;
                    kill.CreateNoWindow = true;
                    Process.Start(kill);
                }
                catch { }
            }
        }
        catch { }
    }

    static bool StartServer(string py, string launcher, out string err)
    {
        err = "";
        try
        {
            ProcessStartInfo psi = new ProcessStartInfo(py, "-B -X utf8 \"" + launcher + "\" --no-browser");
            psi.WorkingDirectory = AppDir;
            psi.UseShellExecute = false;
            psi.CreateNoWindow = true;
            psi.RedirectStandardError = true;
            psi.RedirectStandardOutput = true;
            psi.RedirectStandardInput = true;
            psi.StandardErrorEncoding = Encoding.UTF8;
            psi.StandardOutputEncoding = Encoding.UTF8;
            StringBuilder sb = new StringBuilder();
            using (Process p = new Process())
            {
                p.StartInfo = psi;
                p.OutputDataReceived += delegate(object s, DataReceivedEventArgs e) { };
                p.ErrorDataReceived += delegate(object s, DataReceivedEventArgs e)
                {
                    if (e.Data != null) { lock (sb) { sb.AppendLine(e.Data); } }
                };
                p.Start();
                try { p.StandardInput.Close(); } catch { }
                p.BeginOutputReadLine();
                p.BeginErrorReadLine();
                DateTime end = DateTime.Now.AddSeconds(25);
                while (!p.HasExited && DateTime.Now < end)
                {
                    if (ServerReady()) { try { p.WaitForExit(1500); } catch { } break; }
                    Thread.Sleep(200);
                }
                lock (sb) { err = sb.ToString(); }
                return ServerReady();
            }
        }
        catch (Exception ex)
        {
            err = ex.Message;
            return false;
        }
    }
}

class MainForm : Form
{
    WebView2 web;
    string userData;
    string sessionToken = null;
    bool fallbackBrowser = false;
    int navFailures = 0;

    public MainForm(string userDataFolder)
    {
        userData = userDataFolder;
        Text = Program.AppTitle;
        try { Icon = new Icon(Path.Combine(Program.AppDir, "NightTalk.ico")); } catch { }
        StartPosition = FormStartPosition.CenterScreen;
        Rectangle wa = Screen.PrimaryScreen.WorkingArea;
        int w = Math.Min(1440, Math.Max(960, wa.Width - 80));
        int h = Math.Min(920, Math.Max(640, wa.Height - 60));
        ClientSize = new Size(w, h);
        MinimumSize = new Size(960, 640);
        BackColor = Color.FromArgb(16, 12, 18);

        web = new WebView2();
        web.Dock = DockStyle.Fill;
        web.DefaultBackgroundColor = Color.FromArgb(16, 12, 18);
        web.CoreWebView2InitializationCompleted += OnInitCompleted;
        CoreWebView2CreationProperties props = new CoreWebView2CreationProperties();
        props.UserDataFolder = userData;
        props.AdditionalBrowserArguments = "--autoplay-policy=no-user-gesture-required";
        web.CreationProperties = props;
        Controls.Add(web);

        Load += delegate
        {
            try { web.EnsureCoreWebView2Async(null); }
            catch (Exception ex) { OnInitFailed(ex); }
        };
        FormClosing += OnClosing;
    }

    void OnInitCompleted(object sender, CoreWebView2InitializationCompletedEventArgs e)
    {
        if (!e.IsSuccess || web.CoreWebView2 == null)
        {
            OnInitFailed(e.InitializationException);
            return;
        }
        CoreWebView2 cw = web.CoreWebView2;
        cw.Settings.IsStatusBarEnabled = false;
        cw.Settings.AreDevToolsEnabled = false;
        cw.Settings.AreDefaultScriptDialogsEnabled = true;
        cw.PermissionRequested += OnPermissionRequested;
        cw.NewWindowRequested += OnNewWindowRequested;
        cw.ContainsFullScreenElementChanged += OnFullScreenChanged;
        cw.NavigationCompleted += OnNavigationCompleted;
        web.Source = new Uri(Program.BaseUrl + "/");
    }

    void OnInitFailed(Exception ex)
    {
        // WebView2 运行时不可用：回退到默认浏览器（此时本地服务要继续留给浏览器页面使用）
        fallbackBrowser = true;
        BeginInvoke((Action)delegate
        {
            try { Process.Start(Program.BaseUrl + "/"); } catch { }
            if (!IsDisposed)
            {
                MessageBox.Show(this,
                    "独立窗口无法启动（可能缺少 WebView2 运行时），已改用默认浏览器打开。\n\n" +
                    (ex != null ? ex.Message : ""),
                    Program.AppTitle, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                Close();
            }
        });
    }

    void OnPermissionRequested(object sender, CoreWebView2PermissionRequestedEventArgs e)
    {
        string uri = e.Uri ?? "";
        if (uri.StartsWith(Program.BaseUrl))
        {
            if (e.PermissionKind == CoreWebView2PermissionKind.Microphone ||
                e.PermissionKind == CoreWebView2PermissionKind.Camera ||
                e.PermissionKind == CoreWebView2PermissionKind.ClipboardRead)
            {
                e.State = CoreWebView2PermissionState.Allow;
            }
        }
    }

    void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
    {
        e.Handled = true;
        try
        {
            string uri = e.Uri ?? "";
            if (uri.StartsWith(Program.BaseUrl)) web.CoreWebView2.Navigate(uri);
            else if (uri.Length > 0) Process.Start(uri);
        }
        catch { }
    }

    void OnFullScreenChanged(object sender, object e)
    {
        if (web.CoreWebView2 == null) return;
        if (web.CoreWebView2.ContainsFullScreenElement)
        {
            FormBorderStyle = FormBorderStyle.None;
            WindowState = FormWindowState.Maximized;
        }
        else if (WindowState == FormWindowState.Maximized && FormBorderStyle == FormBorderStyle.None)
        {
            FormBorderStyle = FormBorderStyle.Sizable;
            WindowState = FormWindowState.Normal;
        }
    }

    void OnNavigationCompleted(object sender, CoreWebView2NavigationCompletedEventArgs e)
    {
        if (!e.IsSuccess)
        {
            navFailures++;
            if (navFailures <= 3)
            {
                System.Windows.Forms.Timer t = new System.Windows.Forms.Timer();
                t.Interval = 800;
                t.Tick += delegate
                {
                    t.Stop(); t.Dispose();
                    if (web.CoreWebView2 != null) web.CoreWebView2.Navigate(Program.BaseUrl + "/");
                };
                t.Start();
            }
            return;
        }
        navFailures = 0;
        try
        {
            web.CoreWebView2.ExecuteScriptAsync(
                "(function(){var m=document.querySelector('meta[name=session]');return m?m.content:'';})()")
                .ContinueWith(delegate(System.Threading.Tasks.Task<string> task)
                {
                    if (!task.IsFaulted && !task.IsCanceled)
                    {
                        string raw = task.Result ?? "";
                        raw = raw.Trim();
                        if (raw.Length >= 2 && raw[0] == '"' && raw[raw.Length - 1] == '"')
                        {
                            string val = raw.Substring(1, raw.Length - 2);
                            if (val.Length > 0 && val.IndexOf('\\') < 0) sessionToken = val;
                        }
                    }
                });
        }
        catch { }
    }

    void OnClosing(object sender, FormClosingEventArgs e)
    {
        // 仅当本地服务由本窗口启动、且页面确实在本窗口显示时，关闭窗口才顺带停掉本地服务（释放模型内存）
        if (!Program.StartedServer || fallbackBrowser) return;
        try
        {
            string token = sessionToken;
            if (string.IsNullOrEmpty(token)) token = Program.TokenFromHome();
            if (!string.IsNullOrEmpty(token)) Program.RequestExit(token);
            // 等本地服务正常退出（卸载模型可能耗时数秒）
            DateTime end = DateTime.Now.AddSeconds(6);
            while (Program.PortListening() && DateTime.Now < end)
            {
                Application.DoEvents();
                Thread.Sleep(120);
            }
            if (Program.PortListening()) Program.KillPortOwner();
        }
        catch { }
    }
}