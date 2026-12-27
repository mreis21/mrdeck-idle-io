using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Interop;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using IdleDeck.Core;
using Microsoft.Web.WebView2.Core;

namespace MRdeck;

/// <summary>
/// A janela: mostra <c>tela.html</c> e guarda <c>motor.html</c> numa janela fora da vista. Aqui só passam mensagens entre as duas, os
/// arquivos de dados e dois links que abrem no seu navegador. Nenhuma página do jogo é aberta por este programa.
/// </summary>
internal sealed partial class Janela : Window
{
    private const string Jogo = "https://pokeidle.io/multi"; // a página oficial para jogar com até quatro contas
    private static readonly Color Fundo = Color.FromRgb(28, 14, 20);
    private readonly Grid _corpo = new();
    private readonly Pagina _tela;
    private readonly Pagina _motor;
    private Window? _escondida;
    private NovaVersao? _nova;
    private bool _motorPronto;
    private string? _ultimoPedido; // o que a tela pediu antes de o motor ficar pronto

    public Janela()
    {
        Title = "MRdeck Idle IO";
        Icon = BitmapFrame.Create(new Uri("pack://application:,,,/Resources/AppIcon.ico"));
        Background = new SolidColorBrush(Fundo);
        var area = SystemParameters.WorkArea;
        Width = Math.Min(1366, area.Width);
        Height = Math.Min(820, area.Height);
        MinWidth = 760;
        MinHeight = 520;
        WindowStartupLocation = WindowStartupLocation.CenterScreen;
        if (area.Width <= 1400) WindowState = WindowState.Maximized; // em tela pequena, a janela toda
        _corpo.Children.Add(new TextBlock { Text = "Abrindo…", Foreground = Brushes.BurlyWood, FontSize = 16, HorizontalAlignment = HorizontalAlignment.Center, VerticalAlignment = VerticalAlignment.Center });
        Content = _corpo;

        _tela = new Pagina("tela.html", TimeSpan.FromSeconds(25), web => { while (_corpo.Children.Count > 1) _corpo.Children.RemoveAt(1); if (web is not null) _corpo.Children.Add(web); }, DaTela) { Acordada = () => IsVisible && WindowState != WindowState.Minimized };
        _tela.Carregou += () => { MandarVersao(); if (IsActive) _tela.Focar(); };
        // o motor faz contas longas em processos à parte e responde à tela o tempo todo; sem tela pedindo, ele fica quieto
        _motor = new Pagina("motor.html", TimeSpan.FromMinutes(3), web => { if (_escondida is not null) _escondida.Content = web; if (web is null) _motorPronto = false; }, DoMotor) { Acordada = () => IsVisible && WindowState != WindowState.Minimized };

        SourceInitialized += (_, _) => PintarBarra();
        Activated += (_, _) => Dispatcher.BeginInvoke(_tela.Focar, System.Windows.Threading.DispatcherPriority.Input); // voltou do jogo: já dá para colar
        Loaded += async (_, _) => await ComecarAsync();
        Closed += (_, _) => { _tela.Parar(); _motor.Parar(); _escondida?.Close(); };
    }

    private async Task ComecarAsync()
    {
        try
        {
            _escondida = new Window { Title = "MRdeck · contas", WindowStyle = WindowStyle.ToolWindow, ResizeMode = ResizeMode.NoResize, ShowInTaskbar = false, ShowActivated = false, WindowStartupLocation = WindowStartupLocation.Manual, Left = -32000, Top = -32000, Width = 220, Height = 160 };
            _escondida.Show();
            await _motor.ComecarAsync();
            await _tela.ComecarAsync();
        }
        catch (WebView2RuntimeNotFoundException)
        {
            MessageBox.Show(this, "Falta o componente WebView2 da Microsoft, que mostra as telas do MRdeck. Ele vem com o Windows 11 e com o Microsoft Edge. Instale ou atualize o Edge e abra o MRdeck de novo.", Title, MessageBoxButton.OK, MessageBoxImage.Warning);
            Close();
            return;
        }
        try { _nova = await NovaVersao.ProcurarAsync(Versao); }
        catch (Exception e) when (e is System.Net.Http.HttpRequestException or TaskCanceledException or JsonException or InvalidOperationException) { return; } // sem internet: tenta na próxima vez que abrir
        MandarVersao();
    }

    public void Mostrar()
    {
        if (WindowState == WindowState.Minimized) WindowState = WindowState.Normal;
        Activate();
    }

    private static string Versao => typeof(Janela).Assembly.GetCustomAttributes(typeof(System.Reflection.AssemblyInformationalVersionAttribute), false) is [System.Reflection.AssemblyInformationalVersionAttribute v, ..] ? v.InformationalVersion.Split('+')[0] : "3.0.0";

    private void MandarVersao()
    {
        var nova = _nova is null ? null : new JsonObject { ["versao"] = _nova.Numero.ToString(), ["texto"] = _nova.Novidades };
        _tela.Mandar(new JsonObject { ["canal"] = "versao", ["dados"] = new JsonObject { ["atual"] = Versao, ["nova"] = nova } }.ToJsonString());
    }

    // ---------- Mensagens ----------

    private void DaTela(string json)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            switch (Texto(doc.RootElement, "programa"))
            {
                case "jogo": AbrirNoNavegador(Jogo); return;
                case "nova" when _nova is not null: AbrirNoNavegador(_nova.Pagina); return;
                case not null: return;
            }
        }
        catch (JsonException e) { Programa.Anotar(e); return; }
        if (_motorPronto) _motor.Mandar($$"""{"de":"tela","m":{{json}}}""");
        else _ultimoPedido = json;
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
                    _motor.Mandar(new JsonObject { ["de"] = "inicio", ["arquivos"] = LerArquivos() }.ToJsonString());
                    _motorPronto = true;
                    if (_ultimoPedido is { } pedido) { _ultimoPedido = null; DaTela(pedido); }
                    break;
                case "tela": _tela.Mandar(m.GetProperty("dados").GetRawText()); break;
                case "salvar": Salvar(Texto(m, "nome") ?? "", Texto(m, "texto") ?? ""); break;
                case "erro": Programa.Anotar(new InvalidOperationException("motor: " + Texto(m, "texto"))); break;
            }
        }
        catch (Exception e) when (e is JsonException or KeyNotFoundException or InvalidOperationException) { Programa.Anotar(e); }
    }

    private static void AbrirNoNavegador(string endereco)
    {
        try { Process.Start(new ProcessStartInfo(endereco) { UseShellExecute = true })?.Dispose(); }
        catch (Exception e) when (e is System.ComponentModel.Win32Exception or InvalidOperationException) { Programa.Anotar(e); }
    }

    // ---------- Arquivos: só nomes simples, dentro da pasta de dados ----------

    [GeneratedRegex(@"^[a-z0-9-]{1,40}\.(json|txt)$")]
    private static partial Regex NomeValido();

    private static JsonObject LerArquivos()
    {
        var saida = new JsonObject();
        try
        {
            if (!Directory.Exists(Pastas.Dados)) return saida;
            foreach (var arquivo in Directory.EnumerateFiles(Pastas.Dados))
                if (NomeValido().IsMatch(Path.GetFileName(arquivo))) saida[Path.GetFileName(arquivo)] = File.ReadAllText(arquivo);
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Programa.Anotar(e); }
        return saida;
    }

    private static void Salvar(string nome, string texto)
    {
        if (!NomeValido().IsMatch(nome)) return;
        try
        {
            Directory.CreateDirectory(Pastas.Dados);
            var destino = Path.Combine(Pastas.Dados, nome);
            File.WriteAllText(destino + ".novo", texto);
            for (var i = 0; ; i++) // antivírus ou cópia de segurança podem segurar o arquivo por um instante
                try { File.Move(destino + ".novo", destino, overwrite: true); break; } // troca inteira: nunca fica um arquivo pela metade
                catch (Exception e) when (i < 4 && (e is IOException or UnauthorizedAccessException)) { Thread.Sleep(60); }
        }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { Programa.Anotar(e); }
    }

    private static string? Texto(JsonElement e, string nome) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.String ? v.GetString() : null;

    // ---------- Barra de título na cor do programa (Windows 11) ----------

    [DllImport("dwmapi.dll")]
    private static extern int DwmSetWindowAttribute(IntPtr janela, int atributo, ref int valor, int tamanho);

    private void PintarBarra()
    {
        var janela = new WindowInteropHelper(this).Handle;
        var escura = 1;
        var cor = Fundo.R | (Fundo.G << 8) | (Fundo.B << 16);
        DwmSetWindowAttribute(janela, 20, ref escura, sizeof(int));
        DwmSetWindowAttribute(janela, 35, ref cor, sizeof(int));
    }
}
