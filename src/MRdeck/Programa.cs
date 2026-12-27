using System.IO;
using System.Windows;
using IdleDeck.Core;
using Microsoft.Win32;

namespace MRdeck;

/// <summary>Abre o MRdeck. Ele é só uma janela com as páginas da pasta Central: não abre o jogo e não conversa com ele.</summary>
public sealed class Programa : Application
{
    private const string AbrirNaBandeja = "--tray"; // as versões antigas podiam abrir junto com o Windows, escondidas

    [STAThread]
    public static void Main(string[] args)
    {
        TirarDoInicio();
        if (args.Contains(AbrirNaBandeja)) return; // esta versão não faz nada escondida: só abre quando você quer
        new Programa { ShutdownMode = ShutdownMode.OnMainWindowClose }.Run();
    }

    protected override void OnStartup(StartupEventArgs e)
    {
        base.OnStartup(e);
        DispatcherUnhandledException += (_, x) => { Anotar(x.Exception); x.Handled = true; };
        if (!Instancia.Unica()) { Shutdown(); return; }
        try
        {
            var janela = new Janela();
            MainWindow = janela;
            Instancia.QuandoPedirem(() => Dispatcher.BeginInvoke(janela.Mostrar));
            janela.Show();
        }
        catch (Exception erro)
        {
            Anotar(erro);
            MessageBox.Show($"O MRdeck não conseguiu abrir:\n{erro.Message}\n\nOs detalhes estão em {Path.Combine(Pastas.Raiz, "erros.log")}", "MRdeck Idle IO", MessageBoxButton.OK, MessageBoxImage.Error);
            Shutdown();
        }
    }

    private static void TirarDoInicio()
    {
        if (Pastas.Teste) return;
        try
        {
            using var chave = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run", writable: true);
            // só a entrada que aponta para este mesmo programa: a do BookIdle original, se houver, fica como está
            if (chave?.GetValue("BookIdle") is string atual && Environment.ProcessPath is { } este && atual.Contains(este, StringComparison.OrdinalIgnoreCase)) chave.DeleteValue("BookIdle", throwOnMissingValue: false);
        }
        catch (Exception e) when (e is UnauthorizedAccessException or System.Security.SecurityException or IOException) { Anotar(e); }
    }

    public static void Anotar(Exception erro)
    {
        try
        {
            Directory.CreateDirectory(Pastas.Raiz);
            File.AppendAllText(Path.Combine(Pastas.Raiz, "erros.log"), $"[{DateTime.Now:s}] {erro}\n\n");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { /* sem onde anotar */ }
    }
}

/// <summary>Uma janela só: abrir de novo traz a que já existe para a frente. O nome é o das versões antigas, para as duas não ficarem abertas juntas.</summary>
internal static class Instancia
{
    private static readonly string Sufixo = Pastas.Teste ? ".test" : "";
    private static Mutex? _mutex;
    private static EventWaitHandle? _pedido;

    public static bool Unica()
    {
        _mutex = new Mutex(initiallyOwned: true, @"Local\BookIdle" + Sufixo, out var primeira);
        if (!primeira)
        {
            try { EventWaitHandle.OpenExisting(@"Local\BookIdle.Show" + Sufixo).Set(); } catch (WaitHandleCannotBeOpenedException) { /* a outra está fechando */ }
            return false;
        }
        _pedido = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\BookIdle.Show" + Sufixo);
        return true;
    }

    public static void QuandoPedirem(Action mostrar)
    {
        if (_pedido is not null) ThreadPool.RegisterWaitForSingleObject(_pedido, (_, _) => mostrar(), null, Timeout.Infinite, executeOnlyOnce: false);
    }
}
