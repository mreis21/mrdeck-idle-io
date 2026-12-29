using System.IO;
using System.Text.Json;
using System.Windows;

namespace IdleDeck.App.Modules.Central;

/// <summary>Mercado: resumo das contas, se um anúncio vale a pena, precificador, os seus Pokémons e o lucro. Não compra nem vende.</summary>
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
    public string Title => "Mercado";
    public string UrlPattern => "pokeidle.io";
    public IReadOnlyList<string> AllowedPaths => ["/", "/app"];
    public string? InjectedScript { get; } = LerPonte();
    public string? Description => "Quanto vale cada Pokémon, se um anúncio vale a pena e o lucro das suas contas. Quem compra e vende é você.";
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

/// <summary>PvP: as cinco melhores posições para o time da pessoa, dicas de melhora e Z-Move, com lutas simuladas. Quem muda o time no jogo é ela.</summary>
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
    public string? InjectedScript => null; // usa a ponte do Mercado
    public string? Description => "As cinco melhores posições para o seu time, com lutas simuladas. Só olha para os seus Pokémons, e quem muda o time no jogo é você.";
    public string? Summary => _motor.ResumoPvp;
    public bool FullPage => true;
    public event EventHandler? SummaryChanged;

    public FrameworkElement CreatePanel() => _tela ??= new CentralTela(_motor, "pvp");
    public void OnMessage(int accountIndex, JsonElement data) { }
}

/// <summary>Ranking: os Pokémons mais fortes do jogo em cartas, o que se usa no Ranqueado e os treinadores. Só consulta listas públicas, quando a pessoa abre a tela.</summary>
public sealed class RankingModule : IModuleView
{
    private readonly CentralMotor _motor;
    private CentralTela? _tela;

    public RankingModule(CentralMotor motor)
    {
        _motor = motor;
        _motor.ResumoMudou += (_, _) => SummaryChanged?.Invoke(this, EventArgs.Empty);
    }

    public string Id => "ranking";
    public string Title => "Ranking";
    public string UrlPattern => "pokeidle.io";
    public IReadOnlyList<string> AllowedPaths => ["/", "/app"];
    public string? InjectedScript => null; // usa a ponte do Mercado
    public string? Description => "Os Pokémons mais fortes do jogo em cartas, com o dono e o preço, o que se usa no Ranqueado e os treinadores.";
    public string? Summary => _motor.ResumoRanking;
    public bool FullPage => true;
    public event EventHandler? SummaryChanged;

    public FrameworkElement CreatePanel() => _tela ??= new CentralTela(_motor, "ranking");
    public void OnMessage(int accountIndex, JsonElement data) { }
}

/// <summary>Automações: o que fazer na Equipe de hunt e o que pôr em cada automação do próprio jogo.</summary>
public sealed class AutoModule : IModuleView
{
    private readonly CentralMotor _motor;
    private CentralTela? _tela;

    public AutoModule(CentralMotor motor)
    {
        _motor = motor;
        _motor.ResumoMudou += (_, _) => SummaryChanged?.Invoke(this, EventArgs.Empty);
    }

    public string Id => "auto";
    public string Title => "Automações";
    public string UrlPattern => "pokeidle.io";
    public IReadOnlyList<string> AllowedPaths => ["/", "/app"];
    public string? InjectedScript => null; // usa a ponte do Mercado
    public string? Description => "O que fazer na Equipe de hunt, quem já pode evoluir e o que pôr no Radar do RMT e nas automações do jogo.";
    public string? Summary => _motor.ResumoAuto;
    public bool FullPage => true;
    public event EventHandler? SummaryChanged;

    public FrameworkElement CreatePanel() => _tela ??= new CentralTela(_motor, "auto");
    public void OnMessage(int accountIndex, JsonElement data) { }
}
