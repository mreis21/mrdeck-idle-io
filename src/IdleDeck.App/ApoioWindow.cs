using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Threading;

namespace IdleDeck.App;

/// <summary>"Me pague um energético": o QR code do Pix de quem fez o MRdeck, com a chave e o copia e cola. Nada é enviado pelo app.</summary>
public sealed class ApoioWindow : Window
{
    private const string Chave = "mreis2122@gmail.com";
    private const string CopiaECola = "00020126410014br.gov.bcb.pix0119mreis2122@gmail.com5204000053039865802BR5914MRDECK IDLE IO6006BRASIL62070503***6304BCE2";

    public ApoioWindow(Window dono)
    {
        Title = "Ajude o desenvolvedor";
        Style = (Style)FindResource("ArcadeWindow");
        (Owner, Width, SizeToContent, ResizeMode, ShowInTaskbar) = (dono, 380, SizeToContent.Height, ResizeMode.NoResize, false);
        WindowStartupLocation = WindowStartupLocation.CenterOwner;

        var pilha = new StackPanel { Margin = new Thickness(20) };
        pilha.Children.Add(new TextBlock { Text = "ME PAGUE UM ENERGÉTICO", Style = (Style)FindResource("PixelTitle"), TextWrapping = TextWrapping.Wrap, LineHeight = 16 });
        pilha.Children.Add(new TextBlock
        {
            Text = "O MRdeck é gratuito. Se ele te ajuda no jogo, você pode apoiar com qualquer valor por Pix.",
            TextWrapping = TextWrapping.Wrap, LineHeight = 19, Margin = new Thickness(0, 10, 0, 14),
        });
        var qr = new Image { Source = Figura("PixQr.png"), Width = 212, Height = 212, SnapsToDevicePixels = true };
        RenderOptions.SetBitmapScalingMode(qr, BitmapScalingMode.HighQuality);
        pilha.Children.Add(new Border { Background = Brushes.White, Padding = new Thickness(4), HorizontalAlignment = HorizontalAlignment.Center, Child = qr });
        pilha.Children.Add(new TextBlock { Text = "Chave Pix (e-mail)", Style = (Style)FindResource("MutedText"), Margin = new Thickness(0, 14, 0, 4) });
        pilha.Children.Add(new TextBox { Text = Chave, IsReadOnly = true, HorizontalContentAlignment = HorizontalAlignment.Center });

        var botoes = new StackPanel { Orientation = Orientation.Horizontal, HorizontalAlignment = HorizontalAlignment.Center, Margin = new Thickness(0, 14, 0, 0) };
        botoes.Children.Add(Copiar("Copiar chave", Chave, "ArcadePrimaryButton"));
        botoes.Children.Add(Copiar("Pix copia e cola", CopiaECola, null));
        pilha.Children.Add(botoes);
        Content = pilha;
        PreviewKeyDown += (_, e) => { if (e.Key == System.Windows.Input.Key.Escape) Close(); };
    }

    internal static BitmapImage Figura(string nome) => new(new Uri($"pack://application:,,,/Resources/{nome}"));

    private Button Copiar(string rotulo, string texto, string? estilo)
    {
        var botao = new Button { Content = rotulo, Margin = new Thickness(0, 0, 8, 0), MinWidth = 130 };
        if (estilo is not null) botao.Style = (Style)FindResource(estilo);
        botao.Click += (_, _) =>
        {
            try { Clipboard.SetText(texto); botao.Content = "Copiado"; }
            catch (System.Runtime.InteropServices.ExternalException) { botao.Content = "Tente de novo"; } // outro programa está com a área de transferência
            var volta = new DispatcherTimer { Interval = TimeSpan.FromSeconds(2) };
            volta.Tick += (_, _) => { volta.Stop(); botao.Content = rotulo; };
            volta.Start();
        };
        return botao;
    }
}
