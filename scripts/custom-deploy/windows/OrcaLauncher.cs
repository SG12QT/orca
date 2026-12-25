using System;
using System.Diagnostics;
using System.IO;
using System.Windows.Forms;

internal static class OrcaLauncher
{
    [STAThread]
    private static int Main()
    {
        try
        {
            string root = AppDomain.CurrentDomain.BaseDirectory;
            string repo = Path.GetFullPath(Path.Combine(root, @"..\orca"));
            string runtime = Path.Combine(root, "electron");
            string electron = Path.Combine(runtime, "electron.exe");
            foreach (string path in new[] {
                electron, Path.Combine(repo, @"out\main\index.js"),
                Path.Combine(repo, @"out\renderer\index.html")
            })
            {
                if (!File.Exists(path))
                    throw new FileNotFoundException("找不到启动文件，请检查 Orca 构建或 Electron。\n" + path);
            }

            var start = new ProcessStartInfo(electron, "\"" + repo + "\"")
            {
                WorkingDirectory = repo,
                UseShellExecute = false,
                CreateNoWindow = true
            };
            start.EnvironmentVariables["ORCA_DEV_USER_DATA_PATH"] = Path.Combine(root, "profile");
            start.EnvironmentVariables["ELECTRON_OVERRIDE_DIST_PATH"] = runtime;
            start.EnvironmentVariables.Remove("ELECTRON_RUN_AS_NODE");

            // The unpackaged Orca build watches its parent PID and quits if it disappears.
            // Keep this windowless process alive until Electron exits.
            using (Process desktop = Process.Start(start))
            {
                if (desktop == null)
                    throw new InvalidOperationException("无法启动 Orca 桌面进程。");
                desktop.WaitForExit();
                return desktop.ExitCode;
            }
        }
        catch (Exception error)
        {
            if (Environment.GetEnvironmentVariable("ORCA_BACKGROUND_LAUNCH") != "1")
                MessageBox.Show(error.Message, "Orca 启动失败", MessageBoxButtons.OK, MessageBoxIcon.Error);
            return 1;
        }
    }
}
