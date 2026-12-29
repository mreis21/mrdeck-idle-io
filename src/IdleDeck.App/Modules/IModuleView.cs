using System.Windows;
using IdleDeck.Core.Modules;

namespace IdleDeck.App.Modules;

/// <summary>Módulo com painel próprio, que o app mostra numa janela (botão da lateral).</summary>
public interface IModuleView : IModule
{
    /// <summary>Chamado uma vez, quando o painel do módulo é aberto pela primeira vez.</summary>
    FrameworkElement CreatePanel();

    /// <summary>Subtítulo da janela do módulo (null = sem subtítulo).</summary>
    string? Description { get; }

    /// <summary>Linha curta abaixo do botão da lateral (null = sem resumo).</summary>
    string? Summary { get; }

    /// <summary>Nome curto, para a aba ao lado das contas.</summary>
    string TabTitle => Title;

    /// <summary>Avisos ainda não vistos (número na aba) e o texto do último, para a faixa do topo.</summary>
    int NoticeCount => 0;
    string? Notice => null;
    bool NoticeIsProblem => false;

    /// <summary>Mostra os avisos dentro do painel (clique na faixa).</summary>
    void ShowNotices() { }

    /// <summary>O painel é uma página inteira: sem margem nem descrição em volta.</summary>
    bool FullPage => false;

    /// <summary>O resumo mudou (chegou dado novo das contas): a lateral se atualiza.</summary>
    event EventHandler? SummaryChanged;
}
