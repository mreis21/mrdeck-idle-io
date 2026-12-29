using System.IO;
using System.Net.Http;
using System.Text.Json;
using System.Windows;
using System.Windows.Threading;
using IdleDeck.App.Browser;
using IdleDeck.App.Modules;
using IdleDeck.Core;
using IdleDeck.Core.Kick;
using IdleDeck.Core.Lives;
using IdleDeck.Core.Twitch;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.Wpf;

namespace IdleDeck.App.Lives;

/// <summary>Um resgate feito (ou que não deu certo), para a lista da aba Lives.</summary>
public sealed record LiveBonusEvent(DateTime At, string Profile, string Account, bool Kick, string Channel, string Title, int Cost, int Hours, bool Ok, string? Problem = null);

/// <summary>
/// Resgate automático dos bônus do PokeIdle: para cada conta e site em que a pessoa escolheu um bônus, confere os saldos e,
/// quando algum canal tem pontos bastantes, abre a página de chat dele numa janela escondida, com o login daquela conta, e
/// resgata pelo próprio menu de pontos do site (<c>live-bonus.js</c>). Um de cada vez. Quem prova que deu certo é o saldo.
/// </summary>
public sealed class LiveBonusRunner
{
    private static readonly TimeSpan FirstCheck = TimeSpan.FromSeconds(75);
    /// <summary>De hora em hora: o bônus mais curto dura uma hora, e assim os sites não são consultados o tempo todo.</summary>
    private static readonly TimeSpan Every = TimeSpan.FromHours(1);
    /// <summary>Nenhuma conta pôde ser lida (o jogo ainda abrindo): tenta de novo logo.</summary>
    private static readonly TimeSpan NotReady = TimeSpan.FromMinutes(5);
    /// <summary>Quando a conta não está vinculada no jogo, os pontos voltam em instantes: uma olhada só, depois da volta.</summary>
    private static readonly TimeSpan RefundCheck = TimeSpan.FromMinutes(3);
    private static readonly TimeSpan MenuKnownFor = TimeSpan.FromHours(6);
    private static readonly TimeSpan PageTimeout = TimeSpan.FromSeconds(120);
    private static readonly TimeSpan BrowserTimeout = TimeSpan.FromSeconds(15);
    private static readonly string Script = ReadScript();

    private readonly IModuleHostServices _host;
    private readonly DispatcherTimer _timer = new() { Interval = FirstCheck };
    private readonly Dictionary<(bool Kick, string Channel), (DateTime At, List<LiveBonusReward> Rewards)> _menus = [];
    private readonly Dictionary<(string Profile, bool Kick, string Channel), (int Failures, DateTime Until)> _rest = [];
    private readonly Dictionary<(string Profile, bool Kick), (DateTime Until, string Why)> _stopped = [];
    private readonly Dictionary<(string Profile, bool Kick, string Channel), (DateTime At, int After, int Cost)> _spent = [];
    private readonly HashSet<(bool Kick, string Channel)> _onlyLive = [];
    private readonly List<LiveBonusEvent> _events = [];
    private bool _busy;
    private bool _again;

    public LiveBonusRunner(IModuleHostServices host)
    {
        _host = host;
        LoadEvents();
        _timer.Tick += async (_, _) =>
        {
            _timer.Stop();
            await CheckAsync();
        };
        Schedule(FirstCheck);
    }

    /// <summary>A hora da próxima conferência (null = conferindo agora).</summary>
    public DateTime? Next { get; private set; }

    private void Schedule(TimeSpan wait)
    {
        _timer.Stop();
        _timer.Interval = wait;
        Next = DateTime.Now + wait;
        _timer.Start();
    }

    /// <summary>O botão "Conferir agora": esquece as esperas e confere já.</summary>
    public void CheckNow()
    {
        if (_busy) return;
        _rest.Clear();
        Schedule(TimeSpan.FromSeconds(1));
        Changed?.Invoke(null);
    }

    /// <summary>Os últimos resgates, do mais novo para o mais velho.</summary>
    public IReadOnlyList<LiveBonusEvent> Events => _events;

    /// <summary>Resgatou, falhou ou mudou o que está fazendo. Thread da tela.</summary>
    public event Action<LiveBonusEvent?>? Changed;

    /// <summary>O que está sendo resgatado agora (conta e canal), ou null.</summary>
    public string? Working { get; private set; }

    /// <summary>A pessoa trocou o bônus de uma conta: esquece as esperas dela e confere logo.</summary>
    public void ChoiceChanged(string profile, bool kick)
    {
        _stopped.Remove((profile, kick));
        foreach (var k in _rest.Keys.Where(k => k.Profile == profile && k.Kick == kick).ToList()) _rest.Remove(k);
        Log(profile, $"{Site(kick)}: bônus escolhido = {_host.BonusDaConta(profile).For(kick)}");
        if (_busy) _again = true; else Schedule(TimeSpan.FromSeconds(4));
    }

    /// <summary>Uma frase curta sobre o resgate desta conta neste site (null = nada a dizer).</summary>
    public string? StatusOf(string profile, bool kick)
    {
        if (_host.BonusDaConta(profile).For(kick) == LiveBonusKind.None) return null;
        if (_stopped.TryGetValue((profile, kick), out var stop) && stop.Until > DateTime.Now) return stop.Why;
        var today = _events.Where(e => e.Ok && e.Profile == profile && e.Kick == kick && e.At.Date == DateTime.Today).ToList();
        return today.Count == 0 ? Loc.T("nenhum resgate hoje") : Loc.T("hoje: {0} h de bônus", today.Sum(e => e.Hours));
    }

    private async Task CheckAsync()
    {
        if (_busy) return;
        _busy = true;
        Next = null;
        Changed?.Invoke(null);
        var (wanted, read) = (0, 0);
        var started = DateTime.Now;
        try
        {
            foreach (var kick in new[] { false, true })
            foreach (var info in _host.ContasDasLives())
            {
                var kind = _host.BonusDaConta(info.ProfileName).For(kick);
                if (kind == LiveBonusKind.None || (kick ? info.KickLogin : info.TwitchLogin) is null) continue;
                if (_stopped.TryGetValue((info.ProfileName, kick), out var stop))
                {
                    if (stop.Until > DateTime.Now) continue;
                    _stopped.Remove((info.ProfileName, kick));
                }
                wanted++;
                try { if (await CheckAccountAsync(info, kick)) read++; }
                catch (Exception e) when (e is HttpRequestException or FormatException or TaskCanceledException or TimeoutException)
                {
                    Log(info.Name, $"{Site(kick)}: {e.Message}"); // a próxima volta tenta de novo
                }
            }
            if (_spent.Any(s => s.Value.At >= started))
            {
                await Task.Delay(RefundCheck);
                await CheckRefundsAsync(started);
            }
        }
        catch (Exception e)
        {
            App.Log(e); // nada daqui pode parar as próximas voltas
        }
        finally
        {
            _busy = false;
            Schedule(_again ? TimeSpan.FromSeconds(4) : wanted > 0 && read == 0 ? NotReady : Every);
            _again = false;
            Changed?.Invoke(null);
        }
    }

    /// <summary>Os pontos que acabaram de ser gastos voltaram? Então a conta não está vinculada no jogo, e não adianta insistir.</summary>
    private async Task CheckRefundsAsync(DateTime since)
    {
        foreach (var (key, spent) in _spent.Where(s => s.Value.At >= since).ToList())
        {
            if (_stopped.ContainsKey((key.Profile, key.Kick)) || _host.ContasDasLives().FirstOrDefault(a => a.ProfileName == key.Profile) is not { } info) continue;
            try
            {
                var token = key.Kick ? await _host.ChaveKickAsync(key.Profile) : await _host.ChaveTwitchAsync(key.Profile);
                if (token is null || await ReadOneAsync(key.Kick, token, key.Channel) is not { } now) continue;
                if (LiveBonus.Refunded(spent.After, now, spent.Cost, DateTime.Now - spent.At))
                    Stop(info, key.Kick, key.Channel, Loc.T("os pontos voltaram: vincule a {0} dentro do jogo", Site(key.Kick)));
            }
            catch (Exception e) when (e is HttpRequestException or FormatException or TaskCanceledException) { }
        }
    }

    private static async Task<int?> ReadOneAsync(bool kick, string token, string channel) =>
        kick ? await KickApi.ReadPointsAsync(token, channel, fresh: true)
            : (await TwitchGql.ReadChannelsAsync(token, [channel])).FirstOrDefault()?.Balance;

    /// <summary>Confere todos os canais de uma conta num site. False = não deu para ler nada.</summary>
    private async Task<bool> CheckAccountAsync(LiveAccountInfo info, bool kick)
    {
        var token = kick ? await _host.ChaveKickAsync(info.ProfileName) : await _host.ChaveTwitchAsync(info.ProfileName);
        if (token is null) return false; // sem login agora: a própria aba já avisa
        foreach (var (channel, balance, live) in await ReadBalancesAsync(kick, token))
        {
            // a pessoa pode ter desligado ou trocado no meio da volta
            var kind = _host.BonusDaConta(info.ProfileName).For(kick);
            if (kind == LiveBonusKind.None || _stopped.ContainsKey((info.ProfileName, kick)) || _host.Navegador is not { } browser) return true;
            var key = (info.ProfileName, kick, channel);
            if (_rest.TryGetValue(key, out var rest) && rest.Until > DateTime.Now) continue;

            var known = await MenuAsync(kick, channel);
            if (known is null ? balance < LiveBonus.LowestKnownCost(kind) : LiveBonus.Pick(kind, balance, known) is null) continue;
            if (_onlyLive.Contains((kick, channel)) && !(live ?? await IsLiveAsync(channel))) continue; // só aceita resgate com a live no ar
            // a mais longa pode estar em espera no canal: tenta a seguinte
            var avoid = new List<string>();
            while (avoid.Count < 3 && await RedeemAsync(browser, info, kick, token, channel, kind, balance, avoid) is { } unavailable)
            {
                avoid.Add(unavailable);
                if (!_menus.TryGetValue((kick, channel), out var menu) || LiveBonus.Pick(kind, balance, menu.Rewards.Where(x => !avoid.Contains(x.Title))) is null) break;
                await Task.Delay(TimeSpan.FromSeconds(4));
            }
            await Task.Delay(TimeSpan.FromSeconds(6));
        }
        return true;
    }

    private static async Task<bool> IsLiveAsync(string channel) => (await KickApi.ReadLiveAsync([channel], [])).Contains(channel);

    /// <summary>O saldo da conta em todos os canais da lista (Live null = não perguntei).</summary>
    private async Task<List<(string Channel, int Balance, bool? Live)>> ReadBalancesAsync(bool kick, string token)
    {
        var (twitch, kicks) = _host.CanaisDasLives();
        if (!kick)
            return twitch.Count == 0 ? [] : (await TwitchGql.ReadChannelsAsync(token, twitch)).Where(s => s.Balance is > 0).Select(s => (s.Channel, s.Balance!.Value, (bool?)s.Live)).ToList();
        var result = new List<(string, int, bool?)>();
        foreach (var channel in kicks)
        {
            for (var tries = 0; tries < 2; tries++)
            {
                try
                {
                    if (await KickApi.ReadPointsAsync(token, channel) is > 0 and { } points) result.Add((channel, points, null));
                    break;
                }
                catch (KickBusyException) { await Task.Delay(KickApi.PausedFor + TimeSpan.FromSeconds(1)); } // a Kick pediu uma pausa: espera, sem pressa
                catch (Exception e) when (e is HttpRequestException or FormatException or TaskCanceledException) { break; }
            }
        }
        return result;
    }

    /// <summary>As recompensas do PokeIdle no canal: na Kick a lista é pública; na Twitch é o que o menu mostrou da última vez (null = ainda não vi).</summary>
    private async Task<List<LiveBonusReward>?> MenuAsync(bool kick, string channel)
    {
        if (_menus.TryGetValue((kick, channel), out var menu) && DateTime.Now - menu.At < MenuKnownFor) return menu.Rewards;
        if (!kick) return null;
        try
        {
            var rewards = await KickApi.ReadBonusRewardsAsync(channel);
            _menus[(kick, channel)] = (DateTime.Now, rewards);
            return rewards;
        }
        catch (Exception e) when (e is HttpRequestException or FormatException or TaskCanceledException) { return null; }
    }

    /// <summary>Um resgate. Devolve o título quando o canal não deixa pegar aquela recompensa agora (null = acabou por aqui).</summary>
    private async Task<string?> RedeemAsync(BrowserHost browser, LiveAccountInfo info, bool kick, string token, string channel, LiveBonusKind kind, int balance, List<string> avoid)
    {
        Working = Loc.T("{0}: resgatando em {1}…", info.Name, channel);
        Changed?.Invoke(null);
        JsonElement? result = null;
        string? problem = null;
        try { result = await RunPageAsync(browser, info.ProfileName, kick, channel, kind, balance, avoid); }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or ArgumentException or TimeoutException
                                      or System.Runtime.InteropServices.COMException)
        {
            problem = Loc.T("a página não abriu");
            Log(info.Name, $"{Site(kick)} {channel}: {e.GetType().Name}: {e.Message}");
        }
        finally { Working = null; }

        var why = result is { } r0 ? Text(r0, "motivo") : "";
        if (result is { } r) Remember(kick, channel, r);
        if (result is { } done && done.TryGetProperty("clicou", out var c) && c.ValueKind == JsonValueKind.True
            && done.TryGetProperty("escolhida", out var pick) && pick.ValueKind == JsonValueKind.Object)
        {
            var (title, cost) = (Text(pick, "titulo"), pick.GetProperty("custo").GetInt32());
            var (read, spentTo) = await WaitSpentAsync(kick, token, channel, balance, cost);
            if (spentTo is { } after)
            {
                _spent[(info.ProfileName, kick, channel)] = (DateTime.Now, after, cost);
                _rest.Remove((info.ProfileName, kick, channel));
                Log(info.Name, $"{Site(kick)} {channel}: resgatou \"{title}\" por {cost} (saldo {balance} -> {after})");
                Add(new LiveBonusEvent(DateTime.Now, info.ProfileName, info.Name, kick, channel, title, cost, LiveBonus.HoursOf(title), true));
                return null;
            }
            problem = read ? Loc.T("o site não confirmou o resgate") : Loc.T("pedi o resgate, mas não consegui conferir o saldo");
        }
        Log(info.Name, $"{Site(kick)} {channel}: não resgatou ({(why.Length > 0 ? why : problem)}). saldo {balance}. passo {(result is { } p ? Text(p, "passo") : "-")}. botão \"{(result is { } b ? Text(b, "botao") : "")}\". tela: {(result is { } t ? Text(t, "tela") : "-")}");
        if (why == "indisponivel" && result is { } u && u.TryGetProperty("escolhida", out var refused) && refused.ValueKind == JsonValueKind.Object)
            return Text(refused, "titulo"); // em espera no canal: a próxima volta tenta de novo
        if (why == "so-ao-vivo")
        {
            _onlyLive.Add((kick, channel));
            return null;
        }
        if (why is "falta-saldo" or "sem-tipo" || why == "sem-bonus" && !kick)
        {
            // não é erro: o canal não tem esse bônus, ou ele custa mais do que há. Espera e confere de novo depois
            _rest[(info.ProfileName, kick, channel)] = (0, DateTime.Now + (why == "falta-saldo" ? TimeSpan.FromMinutes(50) : MenuKnownFor));
            Changed?.Invoke(null);
            return null;
        }
        problem ??= why switch
        {
            "sem-menu" => Loc.T("não achei os pontos na página"),
            "sem-bonus" => Loc.T("o menu de pontos não abriu"),
            "sem-detalhes" or "sem-botao" or "pede-texto" => Loc.T("não achei o botão de resgatar"),
            _ => Loc.T("não deu para resgatar"),
        };
        var failures = (_rest.TryGetValue((info.ProfileName, kick, channel), out var before) ? before.Failures : 0) + 1;
        _rest[(info.ProfileName, kick, channel)] = (failures, DateTime.Now + LiveBonus.Backoff(failures));
        Add(new LiveBonusEvent(DateTime.Now, info.ProfileName, info.Name, kick, channel, "", 0, 0, false, problem));
        return null;
    }

    /// <summary>Relê o saldo até ele cair o preço da recompensa (After null = não caiu; Read = deu para ler).</summary>
    private static async Task<(bool Read, int? After)> WaitSpentAsync(bool kick, string token, string channel, int before, int cost)
    {
        var read = false;
        foreach (var seconds in new[] { 2, 6, 12 })
        {
            await Task.Delay(TimeSpan.FromSeconds(seconds));
            try
            {
                var now = await ReadOneAsync(kick, token, channel);
                read |= now is not null;
                if (now is { } n && LiveBonus.Spent(before, n, cost)) return (true, n);
            }
            catch (Exception e) when (e is HttpRequestException or FormatException or TaskCanceledException) { }
        }
        return (read, null);
    }

    /// <summary>Abre o chat do canal fora da tela, com o login da conta, roda o script e espera o resultado.</summary>
    private static async Task<JsonElement?> RunPageAsync(BrowserHost browser, string profileName, bool kick, string channel, LiveBonusKind kind, int balance, List<string> avoid)
    {
        var web = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.Black };
        var window = new Window
        {
            Title = $"MRdeck · bônus · {channel}", WindowStyle = WindowStyle.ToolWindow, ResizeMode = ResizeMode.NoResize,
            ShowInTaskbar = false, ShowActivated = false, WindowStartupLocation = WindowStartupLocation.Manual,
            Left = -32000, Top = -32000, Width = 440, Height = 820, Content = web,
        };
        try
        {
            window.Show();
            var options = browser.Environment.CreateCoreWebView2ControllerOptions();
            options.ProfileName = profileName;
            await web.EnsureCoreWebView2Async(browser.Environment, options).WaitAsync(TimeSpan.FromSeconds(60));
            var core = web.CoreWebView2;
            core.IsMuted = true;
            core.Settings.AreDefaultScriptDialogsEnabled = false;
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            core.NewWindowRequested += (_, e) => e.Handled = true;
            var loaded = new TaskCompletionSource();
            core.DOMContentLoaded += (_, _) => loaded.TrySetResult();
            var name = Uri.EscapeDataString(channel);
            core.Navigate(kick ? $"https://kick.com/popout/{name}/chat" : $"https://www.twitch.tv/popout/{name}/chat?popout=");
            await loaded.Task.WaitAsync(TimeSpan.FromSeconds(40));
            await Task.Delay(2500);
            var request = JsonSerializer.Serialize(new
            {
                site = kick ? "kick" : "twitch", saldo = balance, evitar = avoid,
                tipo = kind switch { LiveBonusKind.Xp => "xp", LiveBonusKind.Capture => "captura", _ => "shiny" },
            });
            await core.ExecuteScriptAsync($"({Script})({request})").WaitAsync(BrowserTimeout);
            var until = DateTime.UtcNow + PageTimeout;
            var clicks = 0;
            while (DateTime.UtcNow < until)
            {
                await Task.Delay(250);
                var json = await core.ExecuteScriptAsync("window.__mrBonus || null").WaitAsync(BrowserTimeout);
                using var doc = JsonDocument.Parse(json);
                if (doc.RootElement.ValueKind != JsonValueKind.Object) continue;
                if (doc.RootElement.GetProperty("fim").ValueKind == JsonValueKind.True) return doc.RootElement.Clone();
                if (doc.RootElement.GetProperty("mouse") is { ValueKind: JsonValueKind.Object } mouse && mouse.GetProperty("n").GetInt32() is var n && n > clicks)
                {
                    clicks = n;
                    await ClickAsync(core, mouse.GetProperty("x").GetDouble(), mouse.GetProperty("y").GetDouble());
                    await core.ExecuteScriptAsync($"window.__mrBonus.mouseFeito = {n}").WaitAsync(BrowserTimeout);
                }
            }
            // não terminou: devolve onde parou (se já tinha confirmado, o saldo é conferido mesmo assim)
            using var last = JsonDocument.Parse(await core.ExecuteScriptAsync("window.__mrBonus || null").WaitAsync(BrowserTimeout));
            return last.RootElement.ValueKind == JsonValueKind.Object ? last.RootElement.Clone() : null;
        }
        finally
        {
            web.Dispose();
            window.Close();
        }
    }

    /// <summary>Um clique de mouse dentro desta página (o mouse da pessoa não se mexe).</summary>
    private static async Task ClickAsync(CoreWebView2 core, double x, double y)
    {
        foreach (var type in new[] { "mouseMoved", "mousePressed", "mouseReleased" })
        {
            var e = JsonSerializer.Serialize(new { type, x, y, button = type == "mouseMoved" ? "none" : "left", clickCount = type == "mouseMoved" ? 0 : 1 });
            await core.CallDevToolsProtocolMethodAsync("Input.dispatchMouseEvent", e).WaitAsync(TimeSpan.FromSeconds(4));
        }
    }

    private void Remember(bool kick, string channel, JsonElement r)
    {
        if (Text(r, "motivo") == "sem-bonus" && !kick) { _menus[(kick, channel)] = (DateTime.Now, []); return; }
        if (!r.TryGetProperty("lista", out var list) || list.ValueKind != JsonValueKind.Array || list.GetArrayLength() == 0) return;
        var rewards = list.EnumerateArray().Select(x => new LiveBonusReward(Text(x, "titulo"), x.GetProperty("custo").GetInt32(), LiveBonus.KindOf(Text(x, "titulo")), LiveBonus.HoursOf(Text(x, "titulo"))))
            .Where(x => x.Kind != LiveBonusKind.None).ToList();
        _menus[(kick, channel)] = (DateTime.Now, rewards);
    }

    private void Stop(LiveAccountInfo info, bool kick, string channel, string why)
    {
        _stopped[(info.ProfileName, kick)] = (DateTime.Now + TimeSpan.FromHours(12), why);
        Log(info.Name, $"{Site(kick)} {channel}: {why}");
        Add(new LiveBonusEvent(DateTime.Now, info.ProfileName, info.Name, kick, channel, "", 0, 0, false, why));
    }

    private void Add(LiveBonusEvent e)
    {
        _events.Insert(0, e);
        if (_events.Count > 200) _events.RemoveRange(200, _events.Count - 200);
        SaveEvents();
        Changed?.Invoke(e);
    }

    private static string Site(bool kick) => kick ? "Kick" : "Twitch";
    private static string Text(JsonElement e, string name) => e.TryGetProperty(name, out var p) && p.ValueKind == JsonValueKind.String ? p.GetString() ?? "" : "";

    private static string ReadScript()
    {
        using var stream = typeof(LiveBonusRunner).Assembly.GetManifestResourceStream("Scripts.live-bonus.js")
            ?? throw new InvalidOperationException("Script live-bonus.js não está embutido.");
        using var reader = new StreamReader(stream);
        return reader.ReadToEnd().Trim();
    }

    private static string EventsPath => Path.Combine(AppPaths.Root, "bonus-lives.json");

    private void LoadEvents()
    {
        try { if (File.Exists(EventsPath)) _events.AddRange(JsonSerializer.Deserialize<List<LiveBonusEvent>>(File.ReadAllText(EventsPath)) ?? []); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException or JsonException) { App.Log(e); }
    }

    private void SaveEvents()
    {
        try { File.WriteAllText(EventsPath, JsonSerializer.Serialize(_events)); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Log(e); }
    }

    /// <summary><c>bonus-lives.log</c> na pasta de dados: o que resgatou e, quando não deu, o que havia na tela. Sem chaves.</summary>
    private static void Log(string account, string text)
    {
        try
        {
            var path = Path.Combine(AppPaths.Root, "bonus-lives.log");
            if (File.Exists(path) && new FileInfo(path).Length > 512 * 1024) File.Delete(path);
            File.AppendAllText(path, $"[{DateTime.Now:dd/MM HH:mm:ss}] {account}: {text.ReplaceLineEndings(" ")}{Environment.NewLine}");
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { }
    }
}
