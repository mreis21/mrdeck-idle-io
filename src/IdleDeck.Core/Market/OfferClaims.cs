namespace IdleDeck.Core.Market;

/// <summary>
/// Quem está com cada oferta: duas contas do mesmo jogo nunca vão atrás da mesma oferta ao mesmo tempo (decisão do
/// usuário, e o jogo também só aceita um pedido por jogador no sorteio). Vale para o Sniper de todas as contas e para a
/// Central do Mercado. A oferta nova fica 2 minutos presa: a reserva dura até ela abrir, e mais <see cref="Lifetime"/>.
/// </summary>
public sealed class OfferClaims
{
    public static readonly TimeSpan Lifetime = TimeSpan.FromSeconds(60);

    /// <summary>O registro único do programa: Sniper e Central usam o mesmo.</summary>
    public static readonly OfferClaims Shared = new();

    private readonly Dictionary<long, (string Owner, DateTimeOffset Until)> _claims = [];
    private readonly object _gate = new();

    /// <param name="opensIn">Quanto falta para a oferta abrir (zero se já dá para comprar).</param>
    public bool TryClaim(long offerId, string owner, DateTimeOffset now, TimeSpan opensIn = default)
    {
        var until = now + (opensIn > TimeSpan.Zero ? opensIn : TimeSpan.Zero) + Lifetime;
        lock (_gate)
        {
            if (_claims.TryGetValue(offerId, out var claim) && claim.Owner != owner && now < claim.Until) return false;
            if (claim.Owner != owner || now >= claim.Until || opensIn > TimeSpan.Zero) _claims[offerId] = (owner, until);
            if (_claims.Count > 500)
                foreach (var old in _claims.Where(c => now >= c.Value.Until).Select(c => c.Key).ToList()) _claims.Remove(old);
            return true;
        }
    }
}

/// <summary>O que várias sessões compartilham: o registro de tentativas da conta, as reservas de oferta entre contas e o dono.</summary>
public sealed record SniperShared(SniperLedger Ledger, OfferClaims Claims, string Owner, BalanceTracker? Tracker = null);
