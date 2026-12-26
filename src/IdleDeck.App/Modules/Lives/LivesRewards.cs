using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using IdleDeck.App.Browser;
using Microsoft.Web.WebView2.Wpf;

namespace IdleDeck.App.Modules.Lives;

/// <summary>
/// O painel "gastar pontos": a página de chat do canal (sem o vídeo), aberta com o login daquela conta, ao lado da tabela.
/// É a própria tela da Twitch ou da Kick: quem escolhe a recompensa e confirma é a pessoa. O app só abre a página certa
/// e, na Twitch, abre o menu de recompensas.
/// </summary>
public sealed class LivesRewards : Border
{
    /// <summary>Só abre o menu de recompensas da Twitch (não escolhe nem confirma nada).</summary>
    private const string OpenTwitchMenu = """
        (() => {
          if (!/(^|\.)twitch\.tv$/.test(location.hostname) || !/\/popout\//.test(location.pathname)) return;
          let n = 0;
          const t = setInterval(() => {
            const b = document.querySelector('[data-test-selector="community-points-summary"] button, .community-points-summary button');
            if (b) { clearInterval(t); b.click(); } else if (++n > 40) clearInterval(t);
          }, 500);
        })();
        """;

    private readonly TextBlock _title = new() { FontSize = 13, FontWeight = FontWeights.Bold, TextTrimming = TextTrimming.CharacterEllipsis };
    private readonly TextBlock _hint = new() { FontSize = 11, TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 3, 0, 0) };
    private readonly Button _full = new() { Padding = new Thickness(10, 3, 10, 3), FontSize = 11 };
    private readonly Grid _page = new();
    private WebView2? _web;
    private int _turn;
    private string _channel = "";
    private bool _kick;

    public LivesRewards()
    {
        Visibility = Visibility.Collapsed;
        BorderThickness = new Thickness(2);
        SetResourceReference(BorderBrushProperty, "Outline");
        SetResourceReference(BackgroundProperty, "Card");
        _title.SetResourceReference(TextBlock.ForegroundProperty, "Text");
        _hint.SetResourceReference(TextBlock.ForegroundProperty, "Muted");

        var close = new Button { Content = "✕", Padding = new Thickness(10, 3, 10, 3), FontSize = 11, ToolTip = Loc.T("Fechar") };
        close.Click += (_, _) => Close();
        _full.Click += (_, _) => { Full = !Full; Paint(); _web?.CoreWebView2?.Navigate(Url()); FullChanged?.Invoke(); };
        var buttons = new StackPanel { Orientation = Orientation.Horizontal, VerticalAlignment = VerticalAlignment.Top };
        buttons.Children.Add(_full);
        buttons.Children.Add(close);
        var texts = new StackPanel();
        texts.Children.Add(_title);
        texts.Children.Add(_hint);
        var header = new DockPanel { Margin = new Thickness(12, 10, 8, 10) };
        DockPanel.SetDock(buttons, Dock.Right);
        header.Children.Add(buttons);
        header.Children.Add(texts);
        var all = new DockPanel();
        DockPanel.SetDock(header, Dock.Top);
        all.Children.Add(header);
        all.Children.Add(_page);
        Child = all;
    }

    /// <summary>Mostrando a página inteira do canal no lugar da tabela.</summary>
    public bool Full { get; private set; }
    public event Action? FullChanged;

    private string Url() => (_kick, Full) switch
    {
        (false, false) => $"https://www.twitch.tv/popout/{Uri.EscapeDataString(_channel)}/chat?popout=",
        (false, true) => $"https://www.twitch.tv/{Uri.EscapeDataString(_channel)}",
        (true, false) => $"https://kick.com/popout/{Uri.EscapeDataString(_channel)}/chat",
        (true, true) => $"https://kick.com/{Uri.EscapeDataString(_channel)}",
    };

    private void Paint()
    {
        _full.Content = Full ? Loc.T("Só o chat") : Loc.T("Página inteira");
        _hint.Text = Full
            ? Loc.T("Página do canal. Abra o menu de pontos perto do chat e escolha a recompensa.")
            : Loc.T("Escolha a recompensa no menu de pontos, embaixo do chat, e confirme. Se ele não aparecer, use Página inteira.");
    }

    /// <summary>Abre o canal com o login da conta (perfil de navegador dela).</summary>
    public async Task OpenAsync(BrowserHost? host, string profileName, string account, string channel, bool kick, int points)
    {
        CloseWeb();
        if (host is null) return;
        (_channel, _kick) = (channel, kick);
        _title.Text = Loc.T("{0}: {1} pontos em {2}", account, points.ToString("N0", Loc.Culture), channel);
        Paint();
        Visibility = Visibility.Visible;
        FullChanged?.Invoke();
        var turn = ++_turn;
        var background = ((SolidColorBrush)Application.Current.Resources["Bg"]).Color;
        var web = new WebView2 { DefaultBackgroundColor = System.Drawing.Color.FromArgb(background.R, background.G, background.B) };
        _web = web;
        _page.Children.Add(web);
        try
        {
            var options = host.Environment.CreateCoreWebView2ControllerOptions();
            options.ProfileName = profileName;
            await web.EnsureCoreWebView2Async(host.Environment, options);
            if (turn != _turn) return;
            var core = web.CoreWebView2;
            core.IsMuted = true; // é para gastar pontos, não para ouvir quatro lives ao mesmo tempo
            core.Settings.IsGeneralAutofillEnabled = false;
            core.Settings.IsPasswordAutosaveEnabled = false;
            if (!kick) await core.AddScriptToExecuteOnDocumentCreatedAsync(OpenTwitchMenu);
            core.NewWindowRequested += (_, e) =>
            {
                e.Handled = true; // link que abriria outra janela: fica aqui dentro, e só dos dois sites
                if (Uri.TryCreate(e.Uri, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps
                    && (uri.Host.EndsWith("twitch.tv", StringComparison.OrdinalIgnoreCase) || uri.Host.EndsWith("kick.com", StringComparison.OrdinalIgnoreCase)))
                    core.Navigate(e.Uri);
            };
            core.Navigate(Url());
        }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or ArgumentException or System.Runtime.InteropServices.COMException)
        {
            App.Log(e);
            if (turn == _turn) Close();
        }
    }

    public void Close()
    {
        CloseWeb();
        Full = false;
        Visibility = Visibility.Collapsed;
        FullChanged?.Invoke();
    }

    private void CloseWeb()
    {
        _turn++;
        var web = _web;
        _web = null;
        if (web is null) return;
        try { _page.Children.Remove(web); web.Dispose(); }
        catch (Exception e) when (e is InvalidOperationException or ObjectDisposedException or System.Runtime.InteropServices.COMException) { App.Log(e); }
    }
}
