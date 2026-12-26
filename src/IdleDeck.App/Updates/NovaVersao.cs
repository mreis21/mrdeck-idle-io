using System.Net.Http;
using System.Text.Json;

namespace IdleDeck.App.Updates;

/// <summary>
/// Vê na página pública do MRdeck no GitHub se saiu versão nova. Só lê o número, as novidades e o endereço da página:
/// quem baixa e instala é você, pelo navegador. Nada do seu PC é enviado.
/// </summary>
public sealed record NovaVersao(Version Numero, string Novidades, string Pagina)
{
    public const string Repositorio = "https://github.com/mreis21/mrdeck-idle-io";
    private const string Api = "https://api.github.com/repos/mreis21/mrdeck-idle-io/releases/latest";
    private static readonly HttpClient Http = new() { Timeout = TimeSpan.FromSeconds(20) };

    /// <summary>A versão publicada, se for mais nova que <paramref name="atual"/>; senão null.</summary>
    public static async Task<NovaVersao?> ProcurarAsync(string atual)
    {
        using var pedido = new HttpRequestMessage(HttpMethod.Get, Api);
        pedido.Headers.UserAgent.ParseAdd("MRdeck-Idle-IO");
        pedido.Headers.Accept.ParseAdd("application/vnd.github+json");
        using var resposta = await Http.SendAsync(pedido);
        if (resposta.StatusCode == System.Net.HttpStatusCode.NotFound) return null; // ainda não há versão publicada
        resposta.EnsureSuccessStatusCode();
        return Ler(await resposta.Content.ReadAsStringAsync(), atual);
    }

    public static NovaVersao? Ler(string json, string atual)
    {
        using var doc = JsonDocument.Parse(json);
        var r = doc.RootElement;
        var numero = (r.TryGetProperty("tag_name", out var t) ? t.GetString() ?? "" : "").TrimStart('v', 'V');
        var pagina = r.TryGetProperty("html_url", out var u) ? u.GetString() ?? "" : "";
        if (!Version.TryParse(numero, out var nova) || !Version.TryParse(atual.Split('-', '+')[0], out var esta) || nova <= esta) return null;
        if (!pagina.StartsWith(Repositorio + "/", StringComparison.OrdinalIgnoreCase)) return null;
        var texto = (r.TryGetProperty("body", out var b) ? b.GetString() ?? "" : "").Replace("\r", "").Trim();
        return new NovaVersao(nova, texto.Length > 900 ? texto[..900] + "…" : texto, pagina);
    }
}
