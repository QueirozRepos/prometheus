using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Net;
using System.Text.RegularExpressions;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace PrometheusLauncher
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new LauncherForm());
        }
    }

    internal sealed class LauncherForm : Form
    {
        private readonly string _projectDir;
        private readonly string _bootstrapScript;
        private readonly string _distInstallerDir;

        private readonly Label _lblStatusInstaller;
        private readonly Label _lblStatusWebView2;
        private readonly Label _lblStatusNode;
        private readonly Label _lblStatusMsvc;
        private readonly Label _lblStatusRust;
        private readonly Label _lblFooterStatus;

        private readonly Button _btnPrimaryTauri;
        private readonly Button _btnPortableApp;
        private readonly Button _btnRebuildTauri;
        private readonly Button _btnOpenDistDir;
        private readonly Button _btnStopExit;

        private readonly NotifyIcon _trayIcon;
        private Process _portableServerProc;
        private bool _forceExit;

        public LauncherForm()
        {
            _projectDir = ResolveProjectDir();
            _bootstrapScript = Path.Combine(_projectDir, "installer", "bootstrap-tauri.ps1");
            _distInstallerDir = Path.Combine(_projectDir, "dist-installer");

            Text = "Prometheus — Inicializador & Instalador Tauri";
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.FixedDialog;
            MaximizeBox = false;
            ClientSize = new Size(560, 465);
            BackColor = Color.FromArgb(15, 18, 26);
            ForeColor = Color.FromArgb(241, 245, 249);
            Font = new Font("Segoe UI", 9.5f, FontStyle.Regular);

            try
            {
                Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            }
            catch { }

            // System Tray Icon (mantem o servidor local vivo quando a janela do launcher e fechada)
            var trayMenu = new ContextMenuStrip();
            trayMenu.Items.Add("Abrir App Prometheus", null, (s, e) => OpenAppWindow("http://127.0.0.1:47821"));
            trayMenu.Items.Add("Reiniciar Servidor Local", null, (s, e) => RestartPortableServer());
            trayMenu.Items.Add("Mostrar Painel do Launcher", null, (s, e) => RestoreFromTray());
            trayMenu.Items.Add(new ToolStripSeparator());
            trayMenu.Items.Add("Parar Servidor e Sair", null, (s, e) => ShutdownAndExit());

            _trayIcon = new NotifyIcon
            {
                Icon = Icon ?? SystemIcons.Application,
                Text = "Prometheus — Servidor Local SQLite",
                ContextMenuStrip = trayMenu,
                Visible = false
            };
            _trayIcon.DoubleClick += (s, e) => RestoreFromTray();

            // Header Prometheus Fire
            var header = new Panel
            {
                Dock = DockStyle.Top,
                Height = 76,
                BackColor = Color.FromArgb(36, 18, 16),
                Padding = new Padding(20, 14, 20, 12)
            };

            var title = new Label
            {
                Text = "PROMETHEUS",
                ForeColor = Color.White,
                Font = new Font("Segoe UI", 16f, FontStyle.Bold),
                AutoSize = true,
                Location = new Point(20, 12)
            };

            var subtitle = new Label
            {
                Text = "Instalador portatil automatico do Tauri + Servidor Local SQLite",
                ForeColor = Color.FromArgb(253, 186, 116),
                Font = new Font("Segoe UI", 9f, FontStyle.Regular),
                AutoSize = true,
                Location = new Point(22, 44)
            };

            header.Controls.Add(title);
            header.Controls.Add(subtitle);
            Controls.Add(header);

            // Card de diagnostico
            var card = new Panel
            {
                Location = new Point(20, 92),
                Size = new Size(520, 185),
                BackColor = Color.FromArgb(20, 25, 35),
                BorderStyle = BorderStyle.FixedSingle
            };

            var cardTitle = new Label
            {
                Text = "Status do Ambiente & Instalador Tauri",
                Font = new Font("Segoe UI", 10f, FontStyle.Bold),
                ForeColor = Color.FromArgb(241, 245, 249),
                AutoSize = true,
                Location = new Point(16, 12)
            };
            card.Controls.Add(cardTitle);

            _lblStatusInstaller = AddStatusRow(card, "Instalador Tauri (.exe / .msi):", 44);
            _lblStatusWebView2 = AddStatusRow(card, "Microsoft WebView2 Runtime:", 70);
            _lblStatusNode = AddStatusRow(card, "Node.js (Runtime / Build):", 96);
            _lblStatusMsvc = AddStatusRow(card, "Visual Studio C++ Build Tools:", 122);
            _lblStatusRust = AddStatusRow(card, "Rust / Cargo (rustup):", 148);

            Controls.Add(card);

            // Botao principal: abrir app agora (Servidor Local + SQLite)
            _btnPortableApp = new Button
            {
                Location = new Point(20, 290),
                Size = new Size(520, 44),
                BackColor = Color.FromArgb(234, 88, 12),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 10.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                Text = "Abrir Prometheus Agora (Servidor Local + SQLite)"
            };
            _btnPortableApp.FlatAppearance.BorderSize = 0;
            _btnPortableApp.Click += OnPortableAppClick;
            Controls.Add(_btnPortableApp);

            // Botao secundario: instalar dependencias / abrir instalador Tauri
            _btnPrimaryTauri = new Button
            {
                Location = new Point(20, 344),
                Size = new Size(520, 38),
                BackColor = Color.FromArgb(37, 99, 235),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 9.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                Text = "Instalar Dependencias e Abrir Instalador Tauri"
            };
            _btnPrimaryTauri.FlatAppearance.BorderSize = 0;
            _btnPrimaryTauri.Click += OnPrimaryTauriClick;
            Controls.Add(_btnPrimaryTauri);

            // Linha de acoes auxiliares
            _btnRebuildTauri = new Button
            {
                Location = new Point(20, 392),
                Size = new Size(180, 32),
                BackColor = Color.FromArgb(28, 35, 49),
                ForeColor = Color.FromArgb(226, 232, 240),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                Cursor = Cursors.Hand,
                Text = "Recompilar Tauri"
            };
            _btnRebuildTauri.FlatAppearance.BorderColor = Color.FromArgb(51, 65, 85);
            _btnRebuildTauri.Click += (s, e) => RunBootstrap(true);
            Controls.Add(_btnRebuildTauri);

            _btnOpenDistDir = new Button
            {
                Location = new Point(210, 392),
                Size = new Size(165, 32),
                BackColor = Color.FromArgb(28, 35, 49),
                ForeColor = Color.FromArgb(226, 232, 240),
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Regular),
                Cursor = Cursors.Hand,
                Text = "Pasta dist-installer"
            };
            _btnOpenDistDir.FlatAppearance.BorderColor = Color.FromArgb(51, 65, 85);
            _btnOpenDistDir.Click += OnOpenDistDirClick;
            Controls.Add(_btnOpenDistDir);

            _btnStopExit = new Button
            {
                Location = new Point(385, 392),
                Size = new Size(155, 32),
                BackColor = Color.FromArgb(127, 29, 29),
                ForeColor = Color.White,
                FlatStyle = FlatStyle.Flat,
                Font = new Font("Segoe UI", 8.5f, FontStyle.Bold),
                Cursor = Cursors.Hand,
                Text = "Parar Servidor e Sair"
            };
            _btnStopExit.FlatAppearance.BorderSize = 0;
            _btnStopExit.Click += (s, e) => ShutdownAndExit();
            Controls.Add(_btnStopExit);

            _lblFooterStatus = new Label
            {
                Location = new Point(20, 434),
                Size = new Size(520, 20),
                ForeColor = Color.FromArgb(148, 163, 184),
                Font = new Font("Segoe UI", 8.2f, FontStyle.Regular),
                Text = "Projeto: " + _projectDir
            };
            Controls.Add(_lblFooterStatus);

            FormClosing += OnFormClosing;
            RefreshStatus();
        }

        private static Label AddStatusRow(Control parent, string labelText, int top)
        {
            var lbl = new Label
            {
                Text = labelText,
                Location = new Point(16, top),
                Size = new Size(220, 20),
                ForeColor = Color.FromArgb(148, 163, 184),
                Font = new Font("Segoe UI", 9f, FontStyle.Regular)
            };
            var value = new Label
            {
                Text = "Verificando...",
                Location = new Point(240, top),
                Size = new Size(265, 20),
                TextAlign = ContentAlignment.MiddleRight,
                Font = new Font("Segoe UI", 9f, FontStyle.Bold)
            };
            parent.Controls.Add(lbl);
            parent.Controls.Add(value);
            return value;
        }

        private static string ResolveProjectDir()
        {
            var exeDir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
            if (File.Exists(Path.Combine(exeDir, "package.json")))
                return exeDir;

            var parent = Directory.GetParent(exeDir);
            if (parent != null && File.Exists(Path.Combine(parent.FullName, "package.json")))
                return parent.FullName;

            return exeDir;
        }

        private static string FetchLocalHealthJson()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:47821/api/health");
                req.Timeout = 700;
                using (var resp = (HttpWebResponse)req.GetResponse())
                {
                    if ((int)resp.StatusCode != 200) return null;
                    using (var reader = new StreamReader(resp.GetResponseStream()))
                    {
                        return reader.ReadToEnd();
                    }
                }
            }
            catch
            {
                return null;
            }
        }

        private static bool IsLocalServerAlive()
        {
            return FetchLocalHealthJson() != null;
        }

        private bool IsRunningServerStale(string healthJson)
        {
            if (string.IsNullOrEmpty(healthJson)) return false;
            if (!healthJson.Contains("\"manager\"") || !healthJson.Contains("\"startedAtMs\""))
                return true;

            try
            {
                var devServerDir = Path.Combine(_projectDir, "dev-server");
                if (!Directory.Exists(devServerDir)) return false;

                var latestWriteUtc = Directory.GetFiles(devServerDir, "*.mjs")
                    .Select(File.GetLastWriteTimeUtc)
                    .DefaultIfEmpty(DateTime.MinValue)
                    .Max();
                var latestMs = (long)(latestWriteUtc - new DateTime(1970, 1, 1, 0, 0, 0, DateTimeKind.Utc)).TotalMilliseconds;

                var key = "\"startedAtMs\":";
                var idx = healthJson.IndexOf(key, StringComparison.Ordinal);
                if (idx < 0) return true;
                var start = idx + key.Length;
                var end = start;
                while (end < healthJson.Length && (char.IsDigit(healthJson[end]) || healthJson[end] == ' ')) end++;
                long startedMs;
                if (long.TryParse(healthJson.Substring(start, end - start).Trim(), out startedMs))
                {
                    return latestMs > startedMs + 1000;
                }
            }
            catch { }
            return false;
        }

        private void StopAnyLocalServer()
        {
            try
            {
                var req = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:47821/api/admin/shutdown");
                req.Method = "POST";
                req.Timeout = 600;
                req.ContentLength = 0;
                using (req.GetResponse()) { }
            }
            catch { }

            try
            {
                if (_portableServerProc != null && !_portableServerProc.HasExited)
                {
                    _portableServerProc.Kill();
                }
            }
            catch { }
            _portableServerProc = null;

            // Garante encerramento caso exista um node antigo na porta 47821 sem endpoint de shutdown
            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = "powershell.exe",
                    Arguments = "-NoProfile -Command \"$c = Get-NetTCPConnection -LocalPort 47821 -State Listen -ErrorAction SilentlyContinue; foreach ($x in $c) { Stop-Process -Id $x.OwningProcess -Force -ErrorAction SilentlyContinue }\"",
                    UseShellExecute = false,
                    CreateNoWindow = true
                };
                using (var p = Process.Start(psi))
                {
                    if (p != null) p.WaitForExit(2500);
                }
            }
            catch { }

            for (int i = 0; i < 15; i++)
            {
                if (!IsLocalServerAlive()) break;
                Thread.Sleep(120);
            }
        }

        private void RestartPortableServer()
        {
            _lblFooterStatus.Text = "Reiniciando servidor local...";
            StopAnyLocalServer();
            OnPortableAppClick(this, EventArgs.Empty);
        }

        private string GetExpectedVersion()
        {
            string[] candidates =
            {
                Path.Combine(_projectDir, "src-tauri", "tauri.conf.json"),
                Path.Combine(_projectDir, "package.json")
            };
            foreach (var file in candidates)
            {
                try
                {
                    if (!File.Exists(file)) continue;
                    var text = File.ReadAllText(file);
                    var m = Regex.Match(text, "\"version\"\\s*:\\s*\"([^\"]+)\"");
                    if (m.Success) return m.Groups[1].Value.Trim();
                }
                catch { }
            }
            return null;
        }

        private DateTime GetLatestSourceWriteUtc()
        {
            var latest = DateTime.MinValue;
            string[] watchFiles =
            {
                Path.Combine(_projectDir, "package.json"),
                Path.Combine(_projectDir, "index.html"),
                Path.Combine(_projectDir, "src-tauri", "tauri.conf.json"),
                Path.Combine(_projectDir, "src-tauri", "Cargo.toml")
            };
            foreach (var f in watchFiles)
            {
                try
                {
                    if (File.Exists(f))
                    {
                        var t = File.GetLastWriteTimeUtc(f);
                        if (t > latest) latest = t;
                    }
                }
                catch { }
            }

            string[] watchDirs =
            {
                Path.Combine(_projectDir, "src"),
                Path.Combine(_projectDir, "src-tauri", "src")
            };
            foreach (var d in watchDirs)
            {
                try
                {
                    if (!Directory.Exists(d)) continue;
                    foreach (var f in Directory.GetFiles(d, "*", SearchOption.AllDirectories))
                    {
                        var t = File.GetLastWriteTimeUtc(f);
                        if (t > latest) latest = t;
                    }
                }
                catch { }
            }
            return latest;
        }

        private string FindExistingTauriInstaller(out bool hasStaleInstaller)
        {
            hasStaleInstaller = false;
            var expectedVer = GetExpectedVersion();
            var latestSrcUtc = GetLatestSourceWriteUtc();
            var setupPattern = string.IsNullOrEmpty(expectedVer) ? "*-setup.exe" : string.Format("*_{0}_*-setup.exe", expectedVer);
            var msiPattern = string.IsNullOrEmpty(expectedVer) ? "*.msi" : string.Format("*_{0}_*.msi", expectedVer);

            string[] dirs =
            {
                _distInstallerDir,
                Path.Combine(_projectDir, "src-tauri", "target", "release", "bundle", "nsis"),
                Path.Combine(_projectDir, "src-tauri", "target", "release", "bundle", "msi")
            };

            foreach (var dir in dirs)
            {
                if (!Directory.Exists(dir)) continue;

                var setup = Directory.GetFiles(dir, setupPattern)
                    .OrderByDescending(File.GetLastWriteTimeUtc)
                    .FirstOrDefault();
                if (setup != null)
                {
                    if (File.GetLastWriteTimeUtc(setup) >= latestSrcUtc) return setup;
                    hasStaleInstaller = true;
                }

                var msi = Directory.GetFiles(dir, msiPattern)
                    .OrderByDescending(File.GetLastWriteTimeUtc)
                    .FirstOrDefault();
                if (msi != null)
                {
                    if (File.GetLastWriteTimeUtc(msi) >= latestSrcUtc) return msi;
                    hasStaleInstaller = true;
                }

                if (!string.IsNullOrEmpty(expectedVer))
                {
                    if (Directory.GetFiles(dir, "*-setup.exe").Length > 0 || Directory.GetFiles(dir, "*.msi").Length > 0)
                    {
                        hasStaleInstaller = true;
                    }
                }
            }
            return null;
        }

        private static bool HasWebView2()
        {
            const string keyPath = @"SOFTWARE\WOW6432Node\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            const string userKeyPath = @"Software\Microsoft\EdgeUpdate\Clients\{F3017226-FE2A-4295-8BDF-00C3A9A7E4C5}";
            try
            {
                using (var k = Registry.LocalMachine.OpenSubKey(keyPath))
                {
                    var v = k != null ? k.GetValue("pv") as string : null;
                    if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true;
                }
                using (var k = Registry.CurrentUser.OpenSubKey(userKeyPath))
                {
                    var v = k != null ? k.GetValue("pv") as string : null;
                    if (!string.IsNullOrEmpty(v) && v != "0.0.0.0") return true;
                }
            }
            catch { }
            return false;
        }

        private static bool HasInPath(string exeName, params string[] extraPaths)
        {
            foreach (var extra in extraPaths)
            {
                if (!string.IsNullOrEmpty(extra) && File.Exists(extra)) return true;
            }
            var pathEnv = Environment.GetEnvironmentVariable("PATH") ?? "";
            foreach (var dir in pathEnv.Split(';'))
            {
                if (string.IsNullOrWhiteSpace(dir)) continue;
                try
                {
                    if (File.Exists(Path.Combine(dir.Trim(), exeName))) return true;
                }
                catch { }
            }
            return false;
        }

        private static bool HasMsvcBuildTools()
        {
            if (HasInPath("cl.exe")) return true;
            var pf86 = Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86);
            var vswhere = Path.Combine(pf86, "Microsoft Visual Studio", "Installer", "vswhere.exe");
            if (!File.Exists(vswhere)) return false;

            try
            {
                var psi = new ProcessStartInfo
                {
                    FileName = vswhere,
                    Arguments = "-latest -products * -requires Microsoft.VisualStudio.Component.VC.Tools.x86.x64 -property installationPath",
                    UseShellExecute = false,
                    RedirectStandardOutput = true,
                    CreateNoWindow = true
                };
                using (var p = Process.Start(psi))
                {
                    var output = p.StandardOutput.ReadToEnd();
                    p.WaitForExit(3000);
                    return !string.IsNullOrWhiteSpace(output);
                }
            }
            catch
            {
                return false;
            }
        }

        private static void SetBadge(Label lbl, bool ok, string okText, string missingText)
        {
            lbl.Text = ok ? ("OK - " + okText) : ("Pendente - " + missingText);
            lbl.ForeColor = ok ? Color.FromArgb(52, 211, 153) : Color.FromArgb(251, 191, 36);
        }

        private void RefreshStatus()
        {
            bool hasStaleInstaller;
            var existingInstaller = FindExistingTauriInstaller(out hasStaleInstaller);
            var expectedVer = GetExpectedVersion();
            var verSuffix = string.IsNullOrEmpty(expectedVer) ? "" : (" (v" + expectedVer + ")");
            var hasInstaller = existingInstaller != null;
            var hasWv2 = HasWebView2();
            var hasNode = HasInPath("node.exe", @"C:\Program Files\nodejs\node.exe");
            var hasMsvc = HasMsvcBuildTools();
            var cargoBin = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.UserProfile),
                ".cargo",
                "bin",
                "cargo.exe"
            );
            var hasRust = HasInPath("cargo.exe", cargoBin);

            SetBadge(
                _lblStatusInstaller,
                hasInstaller,
                "Pronto para abrir" + verSuffix,
                hasStaleInstaller ? ("Desatualizado - Recompilar" + verSuffix) : ("Sera gerado" + verSuffix)
            );
            SetBadge(_lblStatusWebView2, hasWv2, "Instalado", "Sera instalado automaticamente");
            SetBadge(_lblStatusNode, hasNode, "Instalado", "Sera instalado automaticamente");
            SetBadge(_lblStatusMsvc, hasMsvc, "Instalado", "Sera instalado automaticamente");
            SetBadge(_lblStatusRust, hasRust, "Instalado", "Sera instalado automaticamente");

            _btnPrimaryTauri.Text = hasInstaller
                ? ("Abrir Instalador do Tauri" + verSuffix)
                : (hasStaleInstaller
                    ? ("Recompilar e Abrir Instalador Tauri" + verSuffix)
                    : ("Instalar Dependencias e Abrir Instalador Tauri" + verSuffix));

            _btnOpenDistDir.Enabled = Directory.Exists(_distInstallerDir);
        }

        private void OnPrimaryTauriClick(object sender, EventArgs e)
        {
            bool hasStaleInstaller;
            var existing = FindExistingTauriInstaller(out hasStaleInstaller);
            if (existing != null)
            {
                try
                {
                    Process.Start(new ProcessStartInfo(existing) { UseShellExecute = true });
                    _lblFooterStatus.Text = "Instalador Tauri aberto: " + Path.GetFileName(existing);
                }
                catch (Exception ex)
                {
                    MessageBox.Show("Erro ao abrir instalador: " + ex.Message, "Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
                }
                return;
            }

            RunBootstrap(hasStaleInstaller);
        }

        private void RunBootstrap(bool forceRebuild)
        {
            if (!File.Exists(_bootstrapScript))
            {
                MessageBox.Show("Script nao encontrado em:\n" + _bootstrapScript, "Arquivo ausente", MessageBoxButtons.OK, MessageBoxIcon.Error);
                return;
            }

            var extraArgs = forceRebuild ? " -ForceRebuild" : "";
            var psi = new ProcessStartInfo
            {
                FileName = "powershell.exe",
                Arguments = string.Format("-NoProfile -ExecutionPolicy Bypass -File \"{0}\"{1}", _bootstrapScript, extraArgs),
                WorkingDirectory = _projectDir,
                UseShellExecute = true
            };

            try
            {
                var proc = Process.Start(psi);
                _lblFooterStatus.Text = "Executando instalacao e compilacao Tauri...";
                if (proc != null)
                {
                    proc.EnableRaisingEvents = true;
                    proc.Exited += (s, args) =>
                    {
                        try
                        {
                            BeginInvoke((Action)(() =>
                            {
                                RefreshStatus();
                                _lblFooterStatus.Text = proc.ExitCode == 0
                                    ? "Processo concluido com sucesso!"
                                    : "Processo encerrado com codigo " + proc.ExitCode;
                            }));
                        }
                        catch { }
                    };
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Nao foi possivel iniciar o script: " + ex.Message, "Erro", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void OnPortableAppClick(object sender, EventArgs e)
        {
            var health = FetchLocalHealthJson();
            if (health != null)
            {
                if (IsRunningServerStale(health))
                {
                    _lblFooterStatus.Text = "Atualizacao detectada no servidor local — reiniciando...";
                    StopAnyLocalServer();
                }
                else
                {
                    _trayIcon.Visible = true;
                    _lblFooterStatus.Text = "Servidor Local + SQLite ativo em http://127.0.0.1:47821";
                    _btnPortableApp.Text = "Abrir Janela do Prometheus (Servidor Ativo)";
                    OpenAppWindow("http://127.0.0.1:47821");
                    return;
                }
            }

            var serverScript = Path.Combine(_projectDir, "dev-server", "server.mjs");
            var distIndex = Path.Combine(_projectDir, "dist", "index.html");
            if (!File.Exists(serverScript) || !File.Exists(distIndex))
            {
                MessageBox.Show("Build frontend (dist/index.html) ou servidor local nao encontrado.", "Prometheus", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                return;
            }

            try
            {
                _portableServerProc = new Process
                {
                    StartInfo = new ProcessStartInfo
                    {
                        FileName = "node.exe",
                        Arguments = string.Format("\"{0}\"", serverScript),
                        WorkingDirectory = _projectDir,
                        UseShellExecute = false,
                        CreateNoWindow = true
                    }
                };
                _portableServerProc.Start();
                _lblFooterStatus.Text = "Iniciando servidor local + SQLite em http://127.0.0.1:47821 ...";

                var ready = false;
                for (int i = 0; i < 30; i++)
                {
                    Thread.Sleep(200);
                    if (IsLocalServerAlive())
                    {
                        ready = true;
                        break;
                    }
                }

                if (ready)
                {
                    _trayIcon.Visible = true;
                    _lblFooterStatus.Text = "Servidor ativo em http://127.0.0.1:47821 (rodando na bandeja)";
                    _btnPortableApp.Text = "Abrir Janela do Prometheus (Servidor Ativo)";
                    OpenAppWindow("http://127.0.0.1:47821");
                }
                else
                {
                    _lblFooterStatus.Text = "Servidor demorou para responder. Verifique se Node.js 22+ esta instalado.";
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show("Nao foi possivel iniciar o servidor local:\n" + ex.Message, "Prometheus", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private static void OpenAppWindow(string url)
        {
            string[] appBrowsers =
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Microsoft", "Edge", "Application", "msedge.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFiles), "Google", "Chrome", "Application", "chrome.exe"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86), "Google", "Chrome", "Application", "chrome.exe")
            };

            foreach (var browser in appBrowsers)
            {
                if (File.Exists(browser))
                {
                    Process.Start(new ProcessStartInfo
                    {
                        FileName = browser,
                        Arguments = "--app=" + url + " --window-size=1280,820",
                        UseShellExecute = false
                    });
                    return;
                }
            }

            Process.Start(new ProcessStartInfo(url) { UseShellExecute = true });
        }

        private void OnOpenDistDirClick(object sender, EventArgs e)
        {
            if (Directory.Exists(_distInstallerDir))
            {
                Process.Start(new ProcessStartInfo("explorer.exe", _distInstallerDir) { UseShellExecute = true });
            }
        }

        private void RestoreFromTray()
        {
            Show();
            WindowState = FormWindowState.Normal;
            Activate();
        }

        private void ShutdownAndExit()
        {
            _forceExit = true;
            StopAnyLocalServer();
            _trayIcon.Visible = false;
            _trayIcon.Dispose();
            Close();
        }

        private void OnFormClosing(object sender, FormClosingEventArgs e)
        {
            if (!_forceExit && _portableServerProc != null && !_portableServerProc.HasExited)
            {
                e.Cancel = true;
                Hide();
                _trayIcon.Visible = true;
                try
                {
                    _trayIcon.ShowBalloonTip(
                        2500,
                        "Prometheus ativo em segundo plano",
                        "O servidor local SQLite continua rodando na bandeja. Clique com o botao direito no icone de fogo para encerrar.",
                        ToolTipIcon.Info
                    );
                }
                catch { }
                return;
            }

            _trayIcon.Visible = false;
            _trayIcon.Dispose();
        }
    }
}
