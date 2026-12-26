using System.IO;
using System.Text.Json;
using System.Windows;

namespace IdleDeck.App.Modules.Central;

/// <summary>Central do Mercado: monitor de preços, melhores compras, efeito do nível, compra e venda com limites.</summary>
public sealed class CentralModule : IModuleView
{
    private readonly CentralMotor _motor;
    private CentralTela? _tela;

    public CentralModule(CentralMotor motor)
    {
        _motor = motor;
        _motor.ResumoMudou += (_, _) => SummaryChanged?.Invoke(this, EventArgs.Empty);
    }

    public string Id => "central";
    public string Title => "Central do Mercado";
    public string UrlPattern => "pokeidle.io";
    public IReadOnlyList<string> AllowedPaths => ["/", "/app"];
    public string? InjectedScript { get; } = LerPonte();
    public string? Description => "Preços de todo o mercado, o que vale a pena comprar e quanto o nível pesa no preço. Funciona com esta aba fechada.";
    public string? Summary => _motor.ResumoMercado ?? "começando…";
    public string TabTitle => "Mercado";
    public int NoticeCount => _motor.Novos;
    public string? Notice => _motor.Aviso;
    public bool NoticeIsProblem => _motor.AvisoRuim;
    public bool FullPage => true;
    public void ShowNotices() => _tela?.IrPara("resumo");
    public event EventHandler? SummaryChanged;

    public FrameworkElement CreatePanel() => _tela ??= new CentralTela(_motor, "mercado");
    public void OnMessage(int accountIndex, JsonElement data) => _motor.DaConta(accountIndex, data);

    private static string? LerPonte()
    {
        try { return File.ReadAllText(Path.Combine(CentralMotor.Pasta, "ponte.js")); }
        catch (Exception e) when (e is IOException or UnauthorizedAccessException) { App.Log(e); return null; }
    }
}

/// <summary>PvP: posição do time, trocas e reforços, com lutas simuladas contra os times que a conta enfrentou.</summary>
public sealed class PvpModule : IModuleView
{
    private readonly CentralMotor _motor;
    private CentralTela? _tela;

    public PvpModule(CentralMotor motor)
    {
        _motor = motor;
        _motor.ResumoMudou += (_, _) => SummaryChanged?.Invoke(this, EventArgs.Empty);
    }

    public string Id => "pvp";
    public string Title => "PvP";
    public string UrlPattern => "pokeidle.io";
    public IReadOnlyList<string> AllowedPaths => ["/", "/app"];
    public string? InjectedScript => null; // usa a ponte da Central
    public string? Description => "Seu time contra os times que você enfrentou, em lutas simuladas com as regras do jogo.";
    public string? Summary => _motor.ResumoPvp;
    public bool FullPage => true;
    public event EventHandler? SummaryChanged;

    public FrameworkElement CreatePanel() => _tela ??= new CentralTela(_motor, "pvp");
    public void OnMessage(int accountIndex, JsonElement data) { }
}
