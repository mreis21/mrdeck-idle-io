using System.IO;
using System.Runtime.InteropServices;
using System.Windows.Threading;
using IdleDeck.Core;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace MRdeck;

/// <summary>
/// Uma página do próprio MRdeck num WebView2. Só abre os arquivos da pasta <c>Central</c>: qualquer outro endereço é recusado aqui, e a
/// própria página proíbe pedidos para fora (Content-Security-Policy). Se ela parar de dar sinal, abre outra no lugar.
/// </summary>
internal sealed class Pagina
{
    public const string Site = "central.mrdeck"; // um nome que não existe na internet, só aqui dentro
    private static Task<CoreWebView2Environment>? _ambiente;
    private readonly string _arquivo;
    private readonly TimeSpan _semSinal;
    private readonly Action<WebView2?> _por;
    private readonly Action<string> _chegou;
    private readonly DispatcherTimer _vigia;
    private WebView2? _web;
    private int _vez;
    private bool _abrindo;
    private DateTime _desde, _sinal, _volta;

    /// <param name="por">Põe a página na janela; recebe null quando ela sai.</param>
    /// <param name="chegou">Cada mensagem da página, em JSON.</param>
    public Pagina(string arquivo, TimeSpan semSinal, Action<WebView2?> por, Action<string> chegou)
    {
        (_arquivo, _semSinal, _por, _chegou) = (arquivo, semSinal, por, chegou);
        _vigia = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(3) };
        _vigia.Tick += async (_, _) => await VigiarAsync();
    }

    /// <summary>A página acabou de carregar.</summary>
    public event Action? Carregou;

    /// <summary>Enquanto for falso, o silêncio da página não conta: escondida, ela dorme.</summary>
    public Func<bool> Acordada { get; init; } = () => true;

    public async Task ComecarAsync() { _vigia.Start(); await AbrirAsync(); }

    public void Parar() { _vigia.Stop(); Fechar(); }

    /// <summary>Põe o teclado na página, para o Ctrl+V funcionar assim que você volta para a janela.</summary>
    public void Focar()
    {
        try { _web?.Focus(); }
        catch (Exception e) when (EhDoNavegador(e)) { Programa.Anotar(e); }
    }

    public void Mandar(string json)
    {
        if (_web?.CoreWebView2 is not { } core) return;
        try { core.PostWebMessageAsJson(json); }
        catch (Exception e) when (EhDoNavegador(e)) { Programa.Anotar(e); }
    }

    private static Task<CoreWebView2Environment> AmbienteAsync() => _ambiente ??= CoreWebView2Environment.CreateAsync(null, Pastas.Navegador, new CoreWebView2EnvironmentOptions(string.Join(' ',
        "--disable-features=Translate,AutofillServerCommunication,SpellcheckService,msSmartScreenProtection",
        // as contas do PvP seguem no ritmo normal com a janela atrás de outra
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows")));

    private async Task VigiarAsync()
    {
        var agora = DateTime.UtcNow;
        if (agora - _volta > TimeSpan.FromSeconds(20)) _sinal = agora; // o computador dormiu: a página não teve culpa do silêncio
        _volta = agora;
        if (!Acordada()) _sinal = agora;
        if (_abrindo ? agora - _desde > TimeSpan.FromSeconds(45) : _web is null || agora - _sinal > _semSinal) await AbrirAsync();
    }

    private async Task AbrirAsync()
    {
        Fechar();
        var vez = ++_vez;
        _abrindo = true;
        _desde = _sinal = DateTime.UtcNow;
        try
        {
            var ambiente = await AmbienteAsync();
            if (vez != _vez) return;
            var web = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.FromArgb(28, 14, 20) };
            _web = web;
            _por(web);
            await web.EnsureCoreWebView2Async(ambiente);
            if (vez != _vez) return;
            var core = web.CoreWebView2;
            core.SetVirtualHostNameToFolderMapping(Site, Path.Combine(AppContext.BaseDirectory, "Central"), CoreWebView2HostResourceAccessKind.DenyCors);
            core.Settings.IsStatusBarEnabled = false;
            core.Settings.AreDevToolsEnabled = Pastas.Teste;
            core.Settings.AreDefaultContextMenusEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.NewWindowRequested += (_, e) => e.Handled = true;
            core.NavigationStarting += (_, e) => { if (!Nosso(e.Uri)) e.Cancel = true; };
            core.WebMessageReceived += (_, e) => { if (vez != _vez) return; _sinal = DateTime.UtcNow; _chegou(e.WebMessageAsJson); };
            core.NavigationCompleted += (_, _) => { if (vez == _vez) Carregou?.Invoke(); };
            core.ProcessFailed += (_, _) => web.Dispatcher.BeginInvoke(() => { if (vez == _vez) Fechar(); }); // o vigia abre de novo
            core.Navigate($"https://{Site}/{_arquivo}");
        }
        catch (WebView2RuntimeNotFoundException)
        {
            _vigia.Stop();
            throw;
        }
        catch (Exception e) when (EhDoNavegador(e))
        {
            Programa.Anotar(e);
            if (_ambiente is { IsFaulted: true }) _ambiente = null; // a próxima tentativa começa do zero
            if (vez == _vez) Fechar();
        }
        finally { if (vez == _vez) _abrindo = false; }
    }

    private static bool Nosso(string endereco) =>
        endereco.StartsWith($"https://{Site}/", StringComparison.OrdinalIgnoreCase) || endereco.StartsWith("data:", StringComparison.OrdinalIgnoreCase) || endereco.StartsWith($"blob:https://{Site}/", StringComparison.OrdinalIgnoreCase);

    private static bool EhDoNavegador(Exception e) => e is InvalidOperationException or ObjectDisposedException or COMException or ArgumentException or UnauthorizedAccessException or IOException or System.ComponentModel.Win32Exception;

    private void Fechar()
    {
        _vez++;
        _abrindo = false;
        if (_web is not { } web) return;
        _web = null;
        try { _por(null); web.Dispose(); }
        catch (Exception e) when (EhDoNavegador(e)) { Programa.Anotar(e); }
    }
}
