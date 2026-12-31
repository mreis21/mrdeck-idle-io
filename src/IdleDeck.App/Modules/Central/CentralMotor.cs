using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Threading;
using IdleDeck.App.Browser;
using IdleDeck.Core;
using IdleDeck.Core.Site;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace IdleDeck.App.Modules.Central;

/// <summary>
/// O motor do Mercado, do PvP e das Automações: uma página escondida do próprio app (pasta <c>Central</c>), que faz as contas.
/// O que ele sabe das contas vem de <c>ponte.js</c>, que ouve o que o jogo recebe em cada uma. Para o jogo só sai a troca e a evolução de Pokémon
/// da Equipe de hunt, quando a pessoa liga o revezamento; mercado, PvP, Torre e casas não têm caminho.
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
        _host.PlanilhaBaixada += (_, arquivo) => MandarPlanilha(arquivo);
        _timer = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(3) };
        _timer.Tick += async (_, _) => { await GarantirAsync(); MandarContas(); };
        _timer.Start();
    }

    public static string Pasta => Path.Combine(AppContext.BaseDirectory, "Central");
    private static string Dados => Path.Combine(AppPaths.Root, "Central");
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(60) };
    private readonly ChaveDoSite _chaveDoSite = new(Path.Combine(AppPaths.Root, "site.chave"));
    private readonly SiteDoRanking _siteDoRanking = new(Http);

    public string? ResumoMercado { get; private set; }
    public string? ResumoPvp { get; private set; }
    public string? ResumoAuto { get; private set; }
    public string? ResumoRanking { get; private set; }
    /// <summary>Avisos que você ainda não viu no Resumo, e o texto do último.</summary>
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

    private JsonArray Contas()
    {
        var lista = new JsonArray();
        foreach (var id in _host.TodasAsContasDoJogo("pokeidle.io"))
            lista.Add(new JsonObject { ["id"] = id, ["nome"] = _host.NomeDaConta(id) ?? $"Conta {id}", ["perfil"] = _host.PerfilDaConta(id) });
        return lista;
    }

    private void MandarContas()
    {
        if (_pronto) ParaMotor(new JsonObject { ["de"] = "contas", ["contas"] = Contas() }.ToJsonString());
    }

    /// <summary>As regras do Sniper das versões 1 e 2, para virarem sugestão de busca no Radar do RMT do próprio jogo.</summary>
    private JsonArray RegrasDoSniper()
    {
        var saida = new JsonArray();
        foreach (var id in _host.TodasAsContasDoJogo("pokeidle.io"))
        {
            if (_host.RegrasAntigas(id) is not { } antigas) continue;
            var regras = new JsonArray();
            foreach (var r in antigas.Rules)
                regras.Add(new JsonObject { ["tipo"] = r.Kind.ToString(), ["nome"] = r.Label, ["especie"] = r.SpeciesId, ["notaMin"] = r.MinNota, ["gold"] = r.MaxGold, ["orb"] = r.MaxOrb, ["quantos"] = r.MaxQty });
            saida.Add(new JsonObject { ["perfil"] = _host.PerfilDaConta(id), ["regras"] = regras });
        }
        return saida;
    }

    /// <summary>A planilha da Tabela de preços que o jogo acabou de baixar.</summary>
    private void MandarPlanilha(string arquivo)
    {
        if (!_pronto) return;
        try
        {
            if (new FileInfo(arquivo).Length < 40_000_000)
                ParaMotor(new JsonObject { ["de"] = "planilha", ["texto"] = File.ReadAllText(arquivo) }.ToJsonString());
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Log(e); }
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
                    ParaMotor(new JsonObject { ["de"] = "inicio", ["arquivos"] = LerArquivos(), ["contas"] = Contas(), ["sniper"] = RegrasDoSniper() }.ToJsonString());
                    MandarContas();
                    MandarSite();
                    foreach (var id in _host.TodasAsContasDoJogo("pokeidle.io"))
                        _ = _host.ExecutarNaContaAsync(id, "window.__mrEscuta && window.__mrEscuta.repetir()");
                    break;
                case "conta":
                    var texto = JsonSerializer.Serialize(Texto(m, "texto") ?? "");
                    _ = _host.ExecutarNaContaAsync(m.GetProperty("id").GetInt32(), $"window.__mrEscuta && window.__mrEscuta.perguntar({texto})");
                    break;
                case "salvar":
                    Salvar(Texto(m, "nome") ?? "", Texto(m, "texto") ?? "");
                    break;
                case "tela":
                    var dados = m.GetProperty("dados").GetRawText();
                    var alvo = m.TryGetProperty("tela", out var t) && t.ValueKind == JsonValueKind.Number ? t.GetInt32() : 0;
                    foreach (var tela in _telas.Where(x => alvo == 0 || x.Id == alvo).ToList()) tela.Mandar(dados);
                    break;
                case "site":
                    _ = EnviarSiteAsync(Texto(m, "texto") ?? "", Texto(m, "todos"), SiteDoRanking.ArquivosDoPvp
                        .Select(nome => (nome, texto: m.TryGetProperty("pvp", out var p) && p.ValueKind == JsonValueKind.Object ? Texto(p, nome) : null))
                        .Where(x => x.texto is not null).ToDictionary(x => x.nome, x => x.texto!));
                    break;
                case "aviso":
                    _host.Notificar(Texto(m, "titulo") ?? "MRdeck", Texto(m, "texto") ?? "");
                    break;
                case "resumo":
                    ResumoMercado = Texto(m, "mercado");
                    ResumoPvp = Texto(m, "pvp");
                    ResumoAuto = Texto(m, "auto");
                    ResumoRanking = Texto(m, "ranking");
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
    internal void DaTela(CentralTela tela, string json)
    {
        if (json.StartsWith("{\"programa\":", StringComparison.Ordinal)) { TrocarDeAba(json); return; }
        ParaMotor($$"""{"de":"tela","tela":{{tela.Id}},"m":{{json}}}""");
    }

    /// <summary>O site do ranking, a página do GitHub onde se troca o arquivo dele, e a janela que liga o envio sozinho.</summary>
    private void AbrirSite(string? qual)
    {
        if (qual == "ligar")
        {
            if (new SiteWindow(Application.Current.MainWindow, _chaveDoSite, _siteDoRanking).ShowDialog() == true) MandarSite();
            return;
        }
        var endereco = qual switch { "ver" => "https://mreis21.github.io/mrdeck-idle-io/", "enviar" => "https://github.com/mreis21/mrdeck-idle-io/upload/gh-pages", _ => null };
        if (endereco is not null) SiteWindow.Navegar(endereco);
    }

    /// <summary>O motor só sabe se o envio está ligado; a chave não sai daqui.</summary>
    private void MandarSite(string? erro = null, bool resultado = false)
    {
        var m = new JsonObject { ["de"] = "site", ["ligado"] = _chaveDoSite.Existe };
        if (resultado) m["resultado"] = new JsonObject { ["erro"] = erro };
        ParaMotor(m.ToJsonString());
    }

    private async Task EnviarSiteAsync(string json, string? todos, Dictionary<string, string> doPvp)
    {
        string? erro;
        try
        {
            erro = json.Length is < 200 or > 8_000_000 || todos?.Length > 12_000_000 || doPvp.Values.Any(x => x.Length > 4_000_000) ? "Os dados do site vieram vazios ou grandes demais."
                : _chaveDoSite.Ler() is not { Length: > 0 } chave ? "O Windows não abriu a chave do GitHub. Ligue o envio de novo."
                : await _siteDoRanking.EnviarAsync(chave, json, todos, doPvp);
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { erro = "Não consegui falar com o GitHub. Tento de novo em alguns minutos."; }
        catch (Exception e) when (e is InvalidOperationException or JsonException) { App.Log(e); erro = "O GitHub respondeu algo que não entendi."; }
        MandarSite(erro, true);
    }

    /// <summary>Uma página pede para abrir outra aba do programa (um botão "ver formações" no Resumo, por exemplo).</summary>
    private void TrocarDeAba(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            var pagina = Texto(doc.RootElement, "pagina");
            if (Texto(doc.RootElement, "programa") == "site") { AbrirSite(pagina); return; }
            var modulo = pagina switch { "mercado" => "central", "pvp" => "pvp", "auto" => "auto", "ranking" => "ranking", _ => null };
            if (modulo is null) return;
            var aba = Texto(doc.RootElement, "sub") ?? "";
            _host.AbrirModulo(modulo);
            if (NomeDeAba().IsMatch(aba)) _telas.LastOrDefault(t => t.Pagina == pagina)?.IrPara(aba);
        }
        catch (JsonException e) { App.Log(e); }
    }

    [GeneratedRegex("^[a-z]{2,20}$")]
    private static partial Regex NomeDeAba();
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
