using System.IO;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Threading;
using IdleDeck.App.Browser;
using IdleDeck.Core;
using IdleDeck.Core.Market;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace IdleDeck.App.Modules.Central;

/// <summary>
/// O motor da Central do Mercado e do PvP: uma página escondida do próprio app (pasta <c>Central</c>), que faz as contas,
/// vigia o mercado mesmo com as janelas fechadas e fala com o jogo pela ponte <c>ponte.js</c> de cada conta.
/// Aqui só passam mensagens: contas ⇄ motor ⇄ telas, e os arquivos dele em <c>BookIdleData\Central</c>.
/// </summary>
public sealed partial class CentralMotor
{
    public const string Site = "central.bookidle";
    private readonly IModuleHostServices _host;
    private readonly DispatcherTimer _timer;
    private readonly List<CentralTela> _telas = [];
    private Window? _janela;
    private WebView2? _web;
    private BrowserHost? _navegador;
    private bool _abrindo;
    private DateTime _desde;
    private DateTime _sinal;
    private DateTime _volta;
    private int _vez;
    private bool _pronto;

    public CentralMotor(IModuleHostServices host)
    {
        _host = host;
        _host.ContasMudaram += (_, _) => MandarContas();
        _timer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(3) };
        _timer.Tick += async (_, _) => { await GarantirAsync(); MandarContas(); };
        _timer.Start();
    }

    public static string Pasta => Path.Combine(AppContext.BaseDirectory, "Central");
    private static string Dados => Path.Combine(AppPaths.Root, "Central");

    public string? ResumoMercado { get; private set; }
    public string? ResumoPvp { get; private set; }
    /// <summary>Compras e vendas que você ainda não viu no Resumo, e o texto da última.</summary>
    public int Novos { get; private set; }
    public string? Aviso { get; private set; }
    public bool AvisoRuim { get; private set; }
    public event EventHandler? ResumoMudou;

    // ---------- Página do motor ----------

    private async Task GarantirAsync()
    {
        var agora = DateTime.UtcNow;
        if (agora - _volta > TimeSpan.FromSeconds(20)) _sinal = agora; // o computador dormiu: a página não teve culpa do silêncio
        _volta = agora;
        if (_abrindo && agora - _desde < TimeSpan.FromSeconds(45)) return;
        var atual = _host.Navegador;
        if (atual is null) { Fechar(); return; }
        // o motor manda o diagnóstico a cada minuto: três minutos sem nada quer dizer que a página parou
        if (!_abrindo && _web is not null && ReferenceEquals(atual, _navegador) && agora - _sinal < TimeSpan.FromMinutes(3)) return;
        Fechar();
        var vez = ++_vez;
        _abrindo = true;
        _desde = _sinal = agora;
        try
        {
            _navegador = atual;
            _web = new WebView2 { Width = 200, Height = 120, DefaultBackgroundColor = System.Drawing.Color.Black };
            // fora da tela, sem barra de tarefas nem Alt+Tab (o mesmo jeito das lives)
            _janela = new Window
            {
                Title = "MRdeck · motor", WindowStyle = WindowStyle.ToolWindow, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = false,
                ShowActivated = false, WindowStartupLocation = WindowStartupLocation.Manual, Left = -32000, Top = -32000, Width = 220, Height = 160, Content = _web,
            };
            _janela.Show();
            var web = _web;
            await PrepararAsync(web, atual);
            if (vez != _vez) return;
            var core = web.CoreWebView2;
            core.IsMuted = true;
            core.WebMessageReceived += (_, e) => { if (vez != _vez) return; _sinal = DateTime.UtcNow; DoMotor(e.WebMessageAsJson); };
            core.ProcessFailed += (_, _) => Application.Current.Dispatcher.BeginInvoke(() => { if (vez == _vez) Fechar(); }); // o timer abre de novo
            core.Navigate($"https://{Site}/motor.html");
        }
        catch (Exception e) when (e is InvalidOperationException or System.Runtime.InteropServices.COMException or ArgumentException)
        {
            App.Log(e);
            Fechar();
        }
        finally { if (vez == _vez) _abrindo = false; }
    }

    /// <summary>Abre um WebView2 do app (não de uma conta): perfil próprio, só as páginas da pasta <c>Central</c>.</summary>
    internal static async Task PrepararAsync(WebView2 web, BrowserHost navegador)
    {
        var opcoes = navegador.Environment.CreateCoreWebView2ControllerOptions();
        opcoes.ProfileName = "bookidle-central";
        await web.EnsureCoreWebView2Async(navegador.Environment, opcoes);
        var core = web.CoreWebView2;
        core.SetVirtualHostNameToFolderMapping(Site, Pasta, CoreWebView2HostResourceAccessKind.DenyCors);
        core.Settings.IsStatusBarEnabled = false;
        core.Settings.AreDevToolsEnabled = App.IsTestCopy;
        core.Settings.AreDefaultContextMenusEnabled = false;
        core.Settings.IsGeneralAutofillEnabled = false;
        core.NewWindowRequested += (_, e) => e.Handled = true;
        core.NavigationStarting += (_, e) =>
        {
            if (!e.Uri.StartsWith($"https://{Site}/", StringComparison.OrdinalIgnoreCase)) e.Cancel = true;
        };
    }

    private void Fechar()
    {
        _vez++;
        _abrindo = false;
        _pronto = false;
        try { _web?.Dispose(); }
        catch (Exception e) when (e is InvalidOperationException or System.Runtime.InteropServices.COMException) { App.Log(e); }
        _janela?.Close();
        _web = null;
        _janela = null;
        _navegador = null;
    }

    private void ParaMotor(string json)
    {
        if (_web?.CoreWebView2 is not { } core) return;
        try { core.PostWebMessageAsJson(json); }
        catch (Exception e) when (e is InvalidOperationException or ArgumentException or System.Runtime.InteropServices.COMException) { App.Log(e); }
    }

    // ---------- Contas ⇄ motor ----------

    public void DaConta(int id, JsonElement dados)
    {
        if (!_pronto || dados.ValueKind != JsonValueKind.Object) return; // ao ficar pronto, o motor pede que as contas repitam o que perdeu
        ParaMotor($$"""{"de":"conta","id":{{id}},"m":{{dados.GetRawText()}}}""");
    }

    private void MandarContas()
    {
        if (!_pronto) return;
        var lista = new JsonArray();
        foreach (var id in _host.TodasAsContasDoJogo("pokeidle.io"))
            lista.Add(new JsonObject { ["id"] = id, ["nome"] = _host.NomeDaConta(id) ?? $"Conta {id}" });
        ParaMotor(new JsonObject { ["de"] = "contas", ["contas"] = lista }.ToJsonString());
    }

    private void DoMotor(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var m = doc.RootElement;
            switch (Texto(m, "para"))
            {
                case "pronto":
                    _pronto = true;
                    ParaMotor(new JsonObject { ["de"] = "inicio", ["arquivos"] = LerArquivos(), ["teste"] = App.IsTestCopy }.ToJsonString());
                    MandarContas();
                    foreach (var id in _host.TodasAsContasDoJogo("pokeidle.io"))
                        _ = _host.ExecutarNaContaAsync(id, "window.__biCentral && window.__biCentral.repetir()");
                    break;
                case "conta":
                    var texto = JsonSerializer.Serialize(Texto(m, "texto") ?? "");
                    _ = _host.ExecutarNaContaAsync(m.GetProperty("id").GetInt32(), $"window.__biCentral && window.__biCentral.entra({texto})");
                    break;
                case "posse":
                    // a Central pede a oferta antes de comprar: se o Sniper de alguma conta já está nela, a Central não entra
                    var ok = OfferClaims.Shared.TryClaim(m.GetProperty("oferta").GetInt64(), "central", DateTimeOffset.UtcNow, TimeSpan.FromMilliseconds(m.GetProperty("abreEm").GetDouble()));
                    ParaMotor(new JsonObject { ["de"] = "posse", ["seq"] = m.GetProperty("seq").GetInt64(), ["ok"] = ok }.ToJsonString());
                    break;
                case "salvar":
                    Salvar(Texto(m, "nome") ?? "", Texto(m, "texto") ?? "");
                    break;
                case "tela":
                    var dados = m.GetProperty("dados").GetRawText();
                    var alvo = m.TryGetProperty("tela", out var t) && t.ValueKind == JsonValueKind.Number ? t.GetInt32() : 0;
                    foreach (var tela in _telas.Where(x => alvo == 0 || x.Id == alvo).ToList()) tela.Mandar(dados);
                    break;
                case "aviso":
                    _host.Notificar(Texto(m, "titulo") ?? "MRdeck", Texto(m, "texto") ?? "");
                    break;
                case "resumo":
                    ResumoMercado = Texto(m, "mercado");
                    ResumoPvp = Texto(m, "pvp");
                    Novos = m.TryGetProperty("novos", out var n) && n.TryGetInt32(out var quantos) ? quantos : 0;
                    Aviso = Texto(m, "aviso");
                    AvisoRuim = Texto(m, "avisoTipo") is "erro" or "atencao";
                    ResumoMudou?.Invoke(this, EventArgs.Empty);
                    break;
                case "erro":
                    App.Log(new InvalidOperationException("Central: " + Texto(m, "texto")));
                    break;
            }
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException or FormatException) { App.Log(e); }
    }

    // ---------- Telas ⇄ motor ----------

    internal void Entrar(CentralTela tela) { if (!_telas.Contains(tela)) _telas.Add(tela); }
    internal void DaTela(CentralTela tela, string json) => ParaMotor($$"""{"de":"tela","tela":{{tela.Id}},"m":{{json}}}""");
    internal BrowserHost? Navegador => _host.Navegador;

    // ---------- Arquivos (só nomes simples, dentro de BookIdleData\Central) ----------

    [GeneratedRegex(@"^[a-z0-9-]{1,40}\.(json|txt)$")]
    private static partial Regex NomeValido();

    private static JsonObject LerArquivos()
    {
        var saida = new JsonObject();
        try
        {
            if (!Directory.Exists(Dados)) return saida;
            foreach (var arquivo in Directory.EnumerateFiles(Dados))
                if (NomeValido().IsMatch(Path.GetFileName(arquivo))) saida[Path.GetFileName(arquivo)] = File.ReadAllText(arquivo);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Log(e); }
        return saida;
    }

    private static void Salvar(string nome, string texto)
    {
        if (!NomeValido().IsMatch(nome)) return;
        try
        {
            Directory.CreateDirectory(Dados);
            var destino = Path.Combine(Dados, nome);
            File.WriteAllText(destino + ".novo", texto);
            for (var i = 0; ; i++) // antivírus ou cópia de segurança podem segurar o arquivo por um instante
                try { File.Move(destino + ".novo", destino, overwrite: true); break; } // troca inteira: nunca fica um arquivo pela metade
                catch (Exception e) when (i < 4 && (e is IOException or UnauthorizedAccessException)) { Thread.Sleep(60); }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Log(e); }
    }

    private static string? Texto(JsonElement e, string nome) =>
        e.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;
}
