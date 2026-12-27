namespace IdleDeck.Core;

/// <summary>Onde o MRdeck guarda os dados. É a mesma pasta das versões antigas, então preços, partidas e histórico continuam.</summary>
public static class Pastas
{
    /// <summary>Só para testes: aponta para outra pasta, sem tocar nos dados de verdade.</summary>
    public const string Variavel = "BOOKIDLE_HOME";

    public static string Raiz { get; } = Environment.GetEnvironmentVariable(Variavel) is { Length: > 0 } outra
        ? outra
        : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "BookIdleData");

    public static string Dados => Path.Combine(Raiz, "Central");

    /// <summary>Pasta própria do navegador embutido. A das versões antigas, que tinha os logins do jogo, não é usada nem lida.</summary>
    public static string Navegador => Path.Combine(Raiz, "MRdeckWeb");

    public static bool Teste => !string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable(Variavel));
}
