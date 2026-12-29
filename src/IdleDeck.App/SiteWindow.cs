using System.Net.Http;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using IdleDeck.Core.Site;

namespace IdleDeck.App;

/// <summary>Liga o envio sozinho dos dados do site do ranking. A pessoa cria a chave no GitHub dela e cola aqui; ela fica protegida pelo Windows.</summary>
public sealed class SiteWindow : Window
{
    private const string Criar = "https://github.com/settings/personal-access-tokens/new?name=MRdeck+site&description=Atualiza+os+dados+do+ranking&expires_in=365&contents=write";
    private readonly ChaveDoSite _chave;
    private readonly SiteDoRanking _site;
    private readonly PasswordBox _campo = new() { Margin = new Thickness(0, 4, 0, 0), Padding = new Thickness(6) };
    private readonly TextBlock _recado = new() { TextWrapping = TextWrapping.Wrap, Margin = new Thickness(0, 10, 0, 0), MinHeight = 20 };
    private readonly Button _ligar = new() { Content = "Ligar", MinWidth = 120, Margin = new Thickness(0, 0, 8, 0) };

    public SiteWindow(Window? dono, ChaveDoSite chave, SiteDoRanking site)
    {
        (_chave, _site) = (chave, site);
        Title = "Site do ranking";
        Style = (Style)FindResource("ArcadeWindow");
        (Owner, Width, SizeToContent, ResizeMode, ShowInTaskbar) = (dono, 460, SizeToContent.Height, ResizeMode.NoResize, false);
        WindowStartupLocation = dono is null ? WindowStartupLocation.CenterScreen : WindowStartupLocation.CenterOwner;

        var pilha = new StackPanel { Margin = new Thickness(20) };
        pilha.Children.Add(new TextBlock { Text = "ATUALIZAR SOZINHO", Style = (Style)FindResource("PixelTitle"), TextWrapping = TextWrapping.Wrap, LineHeight = 16 });
        pilha.Children.Add(Texto("Com uma chave do seu GitHub, o MRdeck manda os preços do RMT para o site a cada 30 minutos, enquanto estiver aberto.", 10));
        pilha.Children.Add(Texto("1. Abra a página do GitHub. O nome, o prazo e a permissão já vão preenchidos.", 12));
        var abrir = new Button { Content = "Abrir a página do GitHub", HorizontalAlignment = HorizontalAlignment.Left, Margin = new Thickness(0, 6, 0, 0) };
        abrir.Click += (_, _) => Navegar(Criar);
        pilha.Children.Add(abrir);
        pilha.Children.Add(Texto("2. Em Repository access, marque Only select repositories e escolha mrdeck-idle-io.", 12));
        pilha.Children.Add(Texto("3. No fim da página, clique em Generate token, copie a chave e cole aqui:", 8));
        pilha.Children.Add(_campo);
        pilha.Children.Add(Texto("Ela só abre esse repositório. Fica guardada neste computador, protegida pelo Windows. Não mande para ninguém.", 8, true));
        pilha.Children.Add(_recado);

        var botoes = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(0, 12, 0, 0) };
        _ligar.Style = (Style)FindResource("ArcadePrimaryButton");
        _ligar.Click += async (_, _) => await LigarAsync();
        botoes.Children.Add(_ligar);
        if (_chave.Existe)
        {
            var desligar = new Button { Content = "Desligar", Margin = new Thickness(0, 0, 8, 0) };
            desligar.Click += (_, _) => { _chave.Apagar(); DialogResult = true; };
            botoes.Children.Add(desligar);
        }
        var fechar = new Button { Content = "Cancelar", IsCancel = true };
        botoes.Children.Add(fechar);
        pilha.Children.Add(botoes);
        Content = pilha;
    }

    internal static void Navegar(string endereco)
    {
        try { System.Diagnostics.Process.Start(new System.Diagnostics.ProcessStartInfo(endereco) { UseShellExecute = true }); }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { App.Log(e); }
    }

    private TextBlock Texto(string texto, double acima, bool fraco = false)
    {
        var t = new TextBlock { Text = texto, TextWrapping = TextWrapping.Wrap, LineHeight = 19, Margin = new Thickness(0, acima, 0, 0) };
        if (fraco) t.Style = (Style)FindResource("MutedText");
        return t;
    }

    private async Task LigarAsync()
    {
        var chave = _campo.Password.Trim();
        if (chave.Length < 20) { Dizer("Cole a chave que o GitHub mostrou, inteira."); return; }
        _ligar.IsEnabled = false;
        Dizer("Conferindo com o GitHub…");
        try
        {
            var erro = await _site.ConferirAsync(chave);
            if (erro is not null) { Dizer(erro); return; }
            _chave.Guardar(chave);
            DialogResult = true;
        }
        catch (Exception e) when (e is HttpRequestException or TaskCanceledException) { Dizer("Não consegui falar com o GitHub. Veja a internet e tente de novo."); }
        catch (Exception e) when (e is System.IO.IOException or UnauthorizedAccessException or System.Security.Cryptography.CryptographicException) { App.Log(e); Dizer("Não consegui guardar a chave neste computador."); }
        finally { _ligar.IsEnabled = true; }
    }

    private void Dizer(string texto) => _recado.Text = texto;
}
