using System.Net;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace IdleDeck.Core.Site;

/// <summary>
/// Envia o arquivo de dados do site do ranking para o GitHub de quem cuida dele. Usa a chave que a própria pessoa criou lá, que só abre um
/// repositório. Os arquivos ficam sozinhos no ramo <c>dados</c>, sempre com um único envio, para o histórico do repositório não crescer.
/// </summary>
public sealed class SiteDoRanking(HttpClient http, string api = "https://api.github.com", string repositorio = "mreis21/mrdeck-idle-io")
{
    public const string Ramo = "dados";
    public const string Arquivo = "dados.json";
    /// <summary>O resto do ranking, que o site abre logo depois do primeiro.</summary>
    public const string ArquivoDeTodos = "todos.json";
    /// <summary>Os arquivos do guia de comps e do simulador: o que cada elo usa e os times de quem está no Ranqueado.</summary>
    public static readonly string[] ArquivosDoPvp = ["pvp.json", "times.json"];

    /// <summary>Confere se a chave abre o repositório e pode escrever nele. Nulo quando está tudo certo; senão, o que dizer para a pessoa.</summary>
    public async Task<string?> ConferirAsync(string chave, CancellationToken cancel = default)
    {
        var (codigo, corpo) = await PedirAsync(HttpMethod.Get, "", chave, null, cancel);
        if (codigo == HttpStatusCode.Unauthorized) return "O GitHub não reconheceu essa chave. Copie de novo, inteira.";
        if (codigo != HttpStatusCode.OK) return $"Essa chave não abre o repositório {repositorio}. Ao criar, escolha só ele em Repository access.";
        // o GET só mostra a permissão da pessoa: escrever um conteúdo solto confirma a da chave, sem mudar nada no repositório
        if (corpo?["permissions"]?["push"]?.GetValue<bool>() == false) return "Sua conta não pode escrever nesse repositório.";
        (codigo, _) = await PedirAsync(HttpMethod.Post, "/git/blobs", chave, new JsonObject { ["content"] = "MRdeck", ["encoding"] = "utf-8" }, cancel);
        return codigo == HttpStatusCode.Created ? null : "A chave abre o repositório, mas não pode escrever. Em Permissions, deixe Contents como Read and write.";
    }

    /// <summary>Troca os arquivos de dados, todos no mesmo envio. Nulo quando deu certo; senão, o que dizer para a pessoa.</summary>
    public async Task<string?> EnviarAsync(string chave, string json, string? todos = null, IReadOnlyDictionary<string, string>? doPvp = null, CancellationToken cancel = default)
    {
        static JsonObject Folha(string nome, string texto) => new() { ["path"] = nome, ["mode"] = "100644", ["type"] = "blob", ["content"] = texto };
        var folhas = new JsonArray(Folha(Arquivo, json));
        if (!string.IsNullOrEmpty(todos)) folhas.Add(Folha(ArquivoDeTodos, todos));
        foreach (var nome in ArquivosDoPvp) if (doPvp is not null && doPvp.TryGetValue(nome, out var texto) && texto.Length > 2) folhas.Add(Folha(nome, texto));
        var (codigo, corpo) = await PedirAsync(HttpMethod.Post, "/git/trees", chave, new JsonObject { ["tree"] = folhas }, cancel);
        if (codigo != HttpStatusCode.Created) return Motivo(codigo);
        (codigo, corpo) = await PedirAsync(HttpMethod.Post, "/git/commits", chave, new JsonObject
        {
            ["message"] = "Dados do ranking", ["tree"] = corpo?["sha"]?.GetValue<string>(), ["parents"] = new JsonArray(),
        }, cancel);
        if (codigo != HttpStatusCode.Created) return Motivo(codigo);
        var envio = corpo?["sha"]?.GetValue<string>();
        (codigo, _) = await PedirAsync(HttpMethod.Patch, $"/git/refs/heads/{Ramo}", chave, new JsonObject { ["sha"] = envio, ["force"] = true }, cancel);
        if (codigo is HttpStatusCode.NotFound or HttpStatusCode.UnprocessableEntity) // a primeira vez: o ramo ainda não existe
            (codigo, _) = await PedirAsync(HttpMethod.Post, "/git/refs", chave, new JsonObject { ["ref"] = $"refs/heads/{Ramo}", ["sha"] = envio }, cancel);
        return codigo is HttpStatusCode.OK or HttpStatusCode.Created ? null : Motivo(codigo);
    }

    private static string Motivo(HttpStatusCode codigo) => codigo switch
    {
        HttpStatusCode.Unauthorized => "A chave do GitHub venceu ou foi apagada. Ligue o envio de novo com uma chave nova.",
        HttpStatusCode.Forbidden or HttpStatusCode.NotFound => "A chave do GitHub não pode escrever no repositório do site.",
        HttpStatusCode.TooManyRequests => "O GitHub pediu para esperar um pouco.",
        _ => $"O GitHub respondeu {(int)codigo}.",
    };

    private async Task<(HttpStatusCode, JsonNode?)> PedirAsync(HttpMethod metodo, string rota, string chave, JsonObject? corpo, CancellationToken cancel)
    {
        using var pedido = new HttpRequestMessage(metodo, $"{api}/repos/{repositorio}{rota}");
        pedido.Headers.Authorization = new AuthenticationHeaderValue("Bearer", chave);
        pedido.Headers.UserAgent.Add(new ProductInfoHeaderValue("MRdeck", "3"));
        pedido.Headers.Accept.Add(new MediaTypeWithQualityHeaderValue("application/vnd.github+json"));
        if (corpo is not null) pedido.Content = new StringContent(corpo.ToJsonString(), Encoding.UTF8, "application/json");
        using var resposta = await http.SendAsync(pedido, cancel);
        var texto = await resposta.Content.ReadAsStringAsync(cancel);
        try { return (resposta.StatusCode, texto.Length == 0 ? null : JsonNode.Parse(texto)); }
        catch (JsonException) { return (resposta.StatusCode, null); }
    }
}

/// <summary>A chave do GitHub, guardada só neste computador e só para este usuário do Windows (DPAPI). Nunca vai para as páginas do programa.</summary>
public sealed class ChaveDoSite(string arquivo)
{
    private static readonly byte[] Sal = "MRdeck.site.v1"u8.ToArray();
    public bool Existe => File.Exists(arquivo);
    public string? Ler()
    {
        try { return Existe ? Encoding.UTF8.GetString(ProtectedData.Unprotect(File.ReadAllBytes(arquivo), Sal, DataProtectionScope.CurrentUser)) : null; }
        catch (Exception e) when (e is CryptographicException or IOException or UnauthorizedAccessException) { return null; }
    }
    public void Guardar(string chave)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(arquivo)!);
        File.WriteAllBytes(arquivo, ProtectedData.Protect(Encoding.UTF8.GetBytes(chave), Sal, DataProtectionScope.CurrentUser));
    }
    public void Apagar() { if (Existe) File.Delete(arquivo); }
}
