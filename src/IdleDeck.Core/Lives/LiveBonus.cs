using System.Text.Json;
using System.Text.RegularExpressions;

namespace IdleDeck.Core.Lives;

/// <summary>O bônus do PokeIdle que uma conta troca pelos pontos das lives.</summary>
public enum LiveBonusKind { None, Xp, Capture, Shiny }

/// <summary>O que cada conta resgata sozinha, em cada site. Tudo desligado até a pessoa escolher.</summary>
public sealed class LiveBonusChoice
{
    public LiveBonusKind Twitch { get; set; }
    public LiveBonusKind Kick { get; set; }

    public LiveBonusKind For(bool kick) => kick ? Kick : Twitch;
    public void Set(bool kick, LiveBonusKind kind) { if (kick) Kick = kind; else Twitch = kind; }
}

/// <summary>Uma recompensa do PokeIdle num canal: o título do site, o preço em pontos e quantas horas ela dá.</summary>
public sealed record LiveBonusReward(string Title, int Cost, LiveBonusKind Kind, int Hours);

/// <summary>Regras do resgate automático (sem rede nem tela).</summary>
public static partial class LiveBonus
{
    [GeneratedRegex(@"XP\s*Pok[eé]\s*Idle", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex XpTitle();
    [GeneratedRegex(@"Capture\s*Boost", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex CaptureTitle();
    [GeneratedRegex(@"Shiny\s*Boost", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex ShinyTitle();
    [GeneratedRegex(@"\((\d+)\s*h", RegexOptions.IgnoreCase | RegexOptions.CultureInvariant)]
    private static partial Regex HoursInTitle();

    /// <summary>O tipo pelo título; None = não é um bônus do PokeIdle (o canal tem outras recompensas, que nunca são tocadas).</summary>
    public static LiveBonusKind KindOf(string title) =>
        XpTitle().IsMatch(title) ? LiveBonusKind.Xp
        : CaptureTitle().IsMatch(title) ? LiveBonusKind.Capture
        : ShinyTitle().IsMatch(title) ? LiveBonusKind.Shiny
        : LiveBonusKind.None;

    public static int HoursOf(string title) => HoursInTitle().Match(title) is { Success: true } m && int.TryParse(m.Groups[1].Value, out var h) ? h : 1;

    /// <summary>A mais longa que o saldo paga (as horas acumulam no jogo), ou null.</summary>
    public static LiveBonusReward? Pick(LiveBonusKind kind, int balance, IEnumerable<LiveBonusReward> rewards) =>
        kind == LiveBonusKind.None ? null
        : rewards.Where(r => r.Kind == kind && r.Cost > 0 && r.Cost <= balance).OrderByDescending(r => r.Cost).FirstOrDefault();

    /// <summary>O menor preço conhecido de cada bônus: abaixo disso nem vale abrir a página de um canal que ainda não foi visto.</summary>
    public static int LowestKnownCost(LiveBonusKind kind) => kind switch { LiveBonusKind.Xp => 200, LiveBonusKind.Capture => 500, _ => 1000 };

    /// <summary>
    /// Os pontos caíram o preço da recompensa? Assistindo, o saldo sobe um pouco no meio do caminho: metade do preço basta como prova.
    /// </summary>
    public static bool Spent(int before, int after, int cost) => after <= before - cost / 2;

    /// <summary>
    /// Os pontos voltaram: o jogo devolve quando a conta não está vinculada ao site. Em meia hora ninguém junta isso assistindo.
    /// </summary>
    public static bool Refunded(int afterRedeem, int now, int cost, TimeSpan since) => since < TimeSpan.FromMinutes(30) && cost >= 200 && now >= afterRedeem + cost * 9 / 10;

    /// <summary>Quanto esperar depois de n falhas seguidas no mesmo canal (a conferência é de hora em hora).</summary>
    public static TimeSpan Backoff(int failures) => failures switch { <= 3 => TimeSpan.FromMinutes(50), _ => TimeSpan.FromHours(6) };

    /// <summary>Resposta pública de <c>/api/v2/channels/&lt;canal&gt;/rewards</c> da Kick: só os bônus do PokeIdle que estão valendo.</summary>
    public static List<LiveBonusReward> ParseKickRewards(string json)
    {
        JsonDocument doc;
        try { doc = JsonDocument.Parse(json); }
        catch (JsonException e) { throw new FormatException("Resposta da Kick inválida.", e); }
        using (doc)
        {
            var list = doc.RootElement.ValueKind == JsonValueKind.Object && doc.RootElement.TryGetProperty("data", out var data) ? data : doc.RootElement;
            if (list.ValueKind != JsonValueKind.Array) throw new FormatException("Resposta da Kick sem a lista de recompensas.");
            var result = new List<LiveBonusReward>();
            foreach (var r in list.EnumerateArray())
            {
                if (r.ValueKind != JsonValueKind.Object || !r.TryGetProperty("title", out var t) || t.GetString() is not { } title) continue;
                if (!r.TryGetProperty("cost", out var c) || c.ValueKind != JsonValueKind.Number || !c.TryGetInt32(out var cost)) continue;
                if (Is(r, "is_enabled", false) || Is(r, "is_paused", true) || Is(r, "is_user_input_required", true)) continue;
                var kind = KindOf(title);
                if (kind != LiveBonusKind.None) result.Add(new LiveBonusReward(title, cost, kind, HoursOf(title)));
            }
            return result;
        }

        static bool Is(JsonElement e, string name, bool value) =>
            e.TryGetProperty(name, out var p) && p.ValueKind == (value ? JsonValueKind.True : JsonValueKind.False);
    }
}
