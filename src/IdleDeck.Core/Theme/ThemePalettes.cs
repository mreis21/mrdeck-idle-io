using IdleDeck.Core.Settings;

namespace IdleDeck.Core.Theme;

/// <summary>
/// Cores de cada tema: chave do pincel (a mesma de <c>Themes/Arcade.xaml</c>) → <c>#RRGGBB</c>.
/// O app troca a cor dos pincéis no lugar, então tudo que usa o pincel acompanha sem recarregar nada.
/// O <c>HoverGlow</c> (com transparência) não entra: é igual nos dois temas.
/// </summary>
public static class ThemePalettes
{
    private static readonly IReadOnlyDictionary<string, string> Arcade = new Dictionary<string, string>
    {
        ["Bg"] = "#1B1030",
        ["Side"] = "#24143F",
        ["TopBar"] = "#2A1748",
        ["Card"] = "#2F1A52",
        ["CardActive"] = "#4A2785",
        ["Pill"] = "#3B2263",
        ["Field"] = "#160C28",
        ["Outline"] = "#120A22",
        ["Purple"] = "#C45CFF",
        ["Yellow"] = "#FFD25A",
        ["YellowText"] = "#3B1D00",
        ["Green"] = "#5CFF9D",
        ["Orange"] = "#FF8A3D",
        ["Text"] = "#F4ECFF",
        ["Muted"] = "#C4B2E6",
        ["Err"] = "#FF5C7A",
        ["CheckerA"] = "#27144A",
        ["CheckerB"] = "#2D1850",
    };

    /// <summary>Preto e cinza neutros; mesmos acentos amarelo/verde/laranja/vermelho, roxo mais frio.</summary>
    private static readonly IReadOnlyDictionary<string, string> Dark = new Dictionary<string, string>
    {
        ["Bg"] = "#121214",
        ["Side"] = "#1A1A1E",
        ["TopBar"] = "#1E1E23",
        ["Card"] = "#232329",
        ["CardActive"] = "#34343C",
        ["Pill"] = "#2B2B32",
        ["Field"] = "#0D0D0F",
        ["Outline"] = "#000000",
        ["Purple"] = "#9D8CFF",
        ["Yellow"] = "#FFD25A",
        ["YellowText"] = "#3B1D00",
        ["Green"] = "#5CFF9D",
        ["Orange"] = "#FF8A3D",
        ["Text"] = "#EDEDED",
        ["Muted"] = "#A0A0AA",
        ["Err"] = "#FF5C7A",
        ["CheckerA"] = "#18181C",
        ["CheckerB"] = "#1C1C21",
    };

    /// <summary>As cores da própria tela do PokeIdle: painéis marrons, xadrez azul-escuro e botões roxos.</summary>
    private static readonly IReadOnlyDictionary<string, string> Jogo = new Dictionary<string, string>
    {
        ["Bg"] = "#1C0E14",
        ["Side"] = "#2E161D",
        ["TopBar"] = "#3A1820",
        ["Card"] = "#43212A",
        ["CardActive"] = "#7A4C42",
        ["Pill"] = "#5A3038",
        ["Field"] = "#180B11",
        ["Outline"] = "#14070C",
        ["Purple"] = "#8A4CB0",
        ["Yellow"] = "#FFD25A",
        ["YellowText"] = "#3B1D00",
        ["Green"] = "#7DEE9C",
        ["Orange"] = "#FF8A3D",
        ["Text"] = "#FBF1E6",
        ["Muted"] = "#DCBFAE",
        ["Err"] = "#FF8F96",
        ["CheckerA"] = "#14182E",
        ["CheckerB"] = "#1E2648",
    };

    public static IReadOnlyDictionary<string, string> For(ThemeKind kind) => kind switch
    {
        ThemeKind.Dark => Dark,
        ThemeKind.Arcade => Arcade,
        _ => Jogo,
    };

    /// <summary>A ordem do botão de tema: jogo → escuro → roxo → jogo.</summary>
    public static ThemeKind Next(ThemeKind kind) => kind switch
    {
        ThemeKind.Jogo => ThemeKind.Dark,
        ThemeKind.Dark => ThemeKind.Arcade,
        _ => ThemeKind.Jogo,
    };
}
