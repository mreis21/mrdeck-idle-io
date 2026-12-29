using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using IdleDeck.App.Browser;
using Microsoft.Web.WebView2.Wpf;

namespace IdleDeck.App.Modules.Central;

/// <summary>
/// O painel de um dos módulos (mercado, PvP ou automações): uma página do app que conversa com o motor.
/// Fechar a janela do módulo destrói a janela do Windows em que a página vivia, e a página não volta sozinha: por isso cada abertura
/// cria uma página nova, e um vigia abre outra se ela parar de dar sinal.
/// </summary>
public sealed class CentralTela : Grid
{
    private static int _proximo = 1;
    private static readonly TimeSpan SemSinal = TimeSpan.FromSeconds(25);
    private static readonly TimeSpan PrazoDeAbrir = TimeSpan.FromSeconds(30);
    private static readonly TimeSpan FecharEscondidaApos = TimeSpan.FromMinutes(10); // escondida, a página só gasta memória: o motor segue sem ela
    private readonly CentralMotor _motor;
    private readonly string _pagina;
    private readonly DispatcherTimer _vigia;
    private WebView2? _web;
    private BrowserHost? _navegador;
    private int _vez; // cada abertura tem um número: o que sobrar de uma abertura antiga é ignorado
    private bool _abrindo;
    private DateTime _desde;
    private DateTime _sinal;
    private DateTime _volta;
    private DateTime? _escondidaDesde;
    private string? _aba; // aba pedida antes de a página abrir

    public CentralTela(CentralMotor motor, string pagina)
    {
        _motor = motor;
        _pagina = pagina;
        Id = _proximo++;
        MinHeight = 300;
        Children.Add(new TextBlock
        {
            Text = Loc.T("Abrindo…"), HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center,
            Foreground = (Brush)Application.Current.Resources["Muted"],
        });
        _motor.Entrar(this);
        _vigia = new DispatcherTimer(DispatcherPriority.Background) { Interval = TimeSpan.FromSeconds(2) };
        _vigia.Tick += async (_, _) => await VigiarAsync();
        Loaded += async (_, _) => { _vigia.Start(); await AbrirAsync(); };
        Unloaded += (_, _) => { if (!IsLoaded) { _vigia.Stop(); Fechar(); } };
        IsVisibleChanged += async (_, _) =>
        {
            _sinal = DateTime.UtcNow; // escondida, a página dorme: conta de novo ao voltar
            _escondidaDesde = IsVisible ? null : DateTime.UtcNow;
            if (IsVisible && IsLoaded && _web is null && !_abrindo) await AbrirAsync();
        };
        Themes.ThemeManager.Changed += () => Mandar($$"""{"canal":"cores","cores":{{System.Text.Json.JsonSerializer.Serialize(Cores())}}}""");
    }

    public int Id { get; }
    public string Pagina => _pagina;

    private async Task VigiarAsync()
    {
        if (!IsLoaded) return;
        var agora = DateTime.UtcNow;
        if (_abrindo)
        {
            if (agora - _desde > PrazoDeAbrir) { _abrindo = false; await AbrirAsync(); }
            return;
        }
        var janela = Window.GetWindow(this);
        var guardada = janela is null || janela.WindowState == WindowState.Minimized || janela.Owner is { WindowState: WindowState.Minimized } or { IsVisible: false };
        if (agora - _volta > TimeSpan.FromSeconds(20)) _sinal = agora; // o computador dormiu
        _volta = agora;
        if (!IsVisible && agora - _escondidaDesde > FecharEscondidaApos && _web is not null) Fechar();
        if (!IsVisible || guardada) { _sinal = agora; return; }
        if (_web is null || !ReferenceEquals(_motor.Navegador, _navegador) || agora - _sinal > SemSinal) await AbrirAsync();
    }

    private void Fechar()
    {
        _vez++;
        _abrindo = false;
        var web = _web;
        _web = null;
        _navegador = null;
        if (web is null) return;
        try { Children.Remove(web); web.Dispose(); }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException or System.ComponentModel.Win32Exception) { App.Log(e); }
    }

    private async Task AbrirAsync()
    {
        Fechar();
        if (_motor.Navegador is not { } atual) return; // o navegador do app ainda está subindo: o vigia tenta de novo
        var vez = ++_vez;
        _abrindo = true;
        _desde = _sinal = DateTime.UtcNow;
        try
        {
            _navegador = atual;
            var fundo = ((SolidColorBrush)Application.Current.Resources["Bg"]).Color;
            var web = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.FromArgb(fundo.R, fundo.G, fundo.B) };
            _web = web;
            Children.Add(web);
            await CentralMotor.PrepararAsync(web, atual);
            if (vez != _vez) return;
            var core = web.CoreWebView2;
            core.WebMessageReceived += (_, e) =>
            {
                if (vez != _vez) return;
                _sinal = DateTime.UtcNow;
                _motor.DaTela(this, e.WebMessageAsJson);
            };
            core.ProcessFailed += (_, _) => Dispatcher.BeginInvoke(() => { if (vez == _vez) Fechar(); }); // o vigia abre de novo
            var aba = _aba is null ? "" : "/" + _aba;
            _aba = null;
            core.Navigate($"https://{CentralMotor.Site}/tela.html?{string.Join('&', Cores().Select(c => $"{c.Key}={c.Value}"))}#{_pagina}{aba}");
        }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException or ArgumentException)
        {
            App.Log(e);
            if (vez == _vez) Fechar();
        }
        finally { if (vez == _vez) _abrindo = false; }
    }

    /// <summary>As cores do tema em uso, para a página ficar igual ao resto do app.</summary>
    private static Dictionary<string, string> Cores()
    {
        (string Nome, string Pincel)[] pares =
        [
            ("fundo", "Bg"), ("painel", "Card"), ("painel2", "Pill"), ("linha", "CardActive"), ("texto", "Text"), ("fraco", "Muted"),
            ("acento", "Purple"), ("amarelo", "Yellow"), ("bom", "Green"), ("ruim", "Err"),
        ];
        return pares.ToDictionary(p => p.Nome, p =>
        {
            var c = ((SolidColorBrush)Application.Current.Resources[p.Pincel]).Color;
            return $"{c.R:X2}{c.G:X2}{c.B:X2}";
        });
    }

    /// <summary>Leva a página para uma aba dela (agora, ou quando abrir).</summary>
    internal void IrPara(string aba)
    {
        if (_web?.CoreWebView2 is null || _abrindo) { _aba = aba; return; }
        Mandar($$"""{"canal":"ir","sub":"{{aba}}"}""");
    }

    internal void Mandar(string json)
    {
        if (_web?.CoreWebView2 is not { } core) return;
        try { core.PostWebMessageAsJson(json); }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or ArgumentException or System.Runtime.InteropServices.COMException) { App.Log(e); }
    }
}
