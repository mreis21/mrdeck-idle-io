using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Threading;
using System.Windows.Controls.Primitives;
using IdleDeck.Core.Lives;

namespace IdleDeck.App.Modules.Lives;

/// <summary>
/// Painel da janela "Lives": abas Twitch e Kick; em cada uma, um cartão por conta (total de pontos e o que ela assiste)
/// e a tabela dos canais (na ordem da lista do perfil), com quem está ao vivo e o saldo de cada conta em cada canal
/// (selo amarelo ▶ = a conta está assistindo esse canal agora). Relê sozinho a cada minuto enquanto a janela está aberta.
/// </summary>
public sealed class LivesPanel : DockPanel
{
    private static readonly TimeSpan RefreshEvery = TimeSpan.FromMinutes(1);
    private static readonly Brush TwitchColor = Frozen(0x91, 0x46, 0xFF);
    private static readonly Brush KickColor = Frozen(0x53, 0xFC, 0x18);
    private static readonly Brush KickText = Frozen(0x0B, 0x1A, 0x05);

    private readonly LivesModule _module;
    private readonly Button _twitchTab = TabButton("Twitch");
    private readonly Button _kickTab = TabButton("Kick");
    private readonly Button _refresh = new() { Content = Loc.T("⟳ Atualizar"), Padding = new Thickness(12, 5, 12, 5) };
    private readonly TextBlock _status = new() { VerticalAlignment = VerticalAlignment.Center, Margin = new Thickness(14, 0, 0, 0), FontSize = 12 };
    private readonly ContentControl _cards = new();
    private readonly ContentControl _body = new();
    private readonly ScrollViewer _scroll;
    private readonly TextBlock _errors = new() { TextWrapping = TextWrapping.Wrap, FontSize = 11, Margin = new Thickness(0, 10, 0, 0) };
    private readonly DispatcherTimer _timer = new() { Interval = RefreshEvery };
    private readonly LivesRewards _rewards = new() { Width = 400, Margin = new Thickness(12, 0, 0, 0) };
    private bool _kick;
    private bool _loading;
    private bool _again;
    private LiveBoard? _board;
    private bool _boardKick;
    private readonly TextBlock _working = new() { FontSize = 12, FontWeight = FontWeights.Bold, Margin = new Thickness(0, 0, 0, 10), TextWrapping = TextWrapping.Wrap, Visibility = Visibility.Collapsed };

    public LivesPanel(LivesModule module)
    {
        _module = module;
        _status.SetResourceReference(TextBlock.ForegroundProperty, "Muted");
        _errors.SetResourceReference(TextBlock.ForegroundProperty, "Err");

        var top = new DockPanel { Margin = new Thickness(0, 0, 0, 14), LastChildFill = false };
        top.Children.Add(_twitchTab);
        top.Children.Add(_kickTab);
        top.Children.Add(_status);
        DockPanel.SetDock(_refresh, Dock.Right);
        top.Children.Add(_refresh);
        SetDock(top, Dock.Top);
        Children.Add(top);
        _working.SetResourceReference(TextBlock.ForegroundProperty, "Yellow");
        SetDock(_working, Dock.Top);
        Children.Add(_working);
        SetDock(_cards, Dock.Top);
        Children.Add(_cards); // cartões das contas fixos em cima; só a tabela rola
        SetDock(_errors, Dock.Bottom);
        Children.Add(_errors);
        SetDock(_rewards, Dock.Right);
        Children.Add(_rewards);
        _scroll = new ScrollViewer { Content = _body, VerticalScrollBarVisibility = ScrollBarVisibility.Auto, HorizontalScrollBarVisibility = ScrollBarVisibility.Auto };
        Children.Add(_scroll);

        _twitchTab.Click += (_, _) => { _rewards.Close(); _kick = false; _scroll.ScrollToTop(); _ = LoadAsync(); };
        _kickTab.Click += (_, _) => { _rewards.Close(); _kick = true; _scroll.ScrollToTop(); _ = LoadAsync(); };
        _refresh.Click += (_, _) => _ = LoadAsync();
        _timer.Tick += (_, _) => _ = LoadAsync();
        _module.ContasMudaram += (_, _) => Dispatcher.BeginInvoke(() => { if (IsVisible) _ = LoadAsync(); });

        _rewards.FullChanged += () =>
        {
            // página inteira: ocupa o lugar da tabela
            _scroll.Visibility = _cards.Visibility = _rewards.Full ? Visibility.Collapsed : Visibility.Visible;
            _rewards.Width = _rewards.Full ? double.NaN : 400;
            SetDock(_rewards, _rewards.Full ? Dock.Top : Dock.Right);
            LastChildFill = !_rewards.Full;
            _rewards.Height = _rewards.Full ? Math.Max(300, ActualHeight - 60) : double.NaN;
        };

        // só lê enquanto a janela está aberta
        IsVisibleChanged += (_, _) =>
        {
            if (IsVisible) { _module.Seen(); _ = LoadAsync(); _timer.Start(); }
            else { _timer.Stop(); _rewards.Close(); }
        };
        PaintTabs();
    }

    private async Task LoadAsync()
    {
        PaintTabs();
        if (_loading) { _again = true; return; } // trocou de aba no meio da leitura: lê de novo quando acabar
        _loading = true;
        _status.Text = Loc.T("lendo…");
        _refresh.IsEnabled = false;
        try
        {
            var kick = _kick;
            var (board, errors) = kick ? await _module.ReadKickAsync() : await _module.ReadTwitchAsync();
            if (kick != _kick) return;
            (_board, _boardKick) = (board, kick);
            _cards.Content = board.Accounts.Count > 0 && board.Rows.Count > 0 ? AccountCards(board) : null;
            Redraw();
            _errors.Text = string.Join("\n", errors);
            _status.Text = Loc.T("atualizado às {0:HH:mm} · {1} ao vivo de {2}", DateTime.Now, board.Rows.Count(r => r.Live), board.Rows.Count);
        }
        finally
        {
            _loading = false;
            _refresh.IsEnabled = true;
            if (_again) { _again = false; _ = LoadAsync(); }
        }
    }

    /// <summary>O resgate automático fez ou está fazendo algo: mostra já, e relê os saldos se um resgate deu certo.</summary>
    public void BonusChanged(bool redeemed)
    {
        PaintWorking();
        if (!IsVisible) return;
        if (redeemed) _ = LoadAsync();
        else Redraw();
    }

    private void PaintWorking()
    {
        _working.Text = _module.Bonus.Working ?? "";
        _working.Visibility = _module.Bonus.Working is null ? Visibility.Collapsed : Visibility.Visible;
    }

    /// <summary>Quando é a próxima conferência dos bônus, com o botão para conferir na hora.</summary>
    private UIElement? NextCheck(LiveBoard board)
    {
        if (!board.Accounts.Any(a => _module.BonusDe(a, _kick) != LiveBonusKind.None)) return null;
        var row = new StackPanel { Orientation = Orientation.Horizontal, Margin = new Thickness(2, 0, 0, 10) };
        var next = _module.Bonus.Next;
        var text = Label(next is { } at ? Loc.T("Os bônus são conferidos de 1 em 1 hora. Próxima vez: {0:HH:mm}.", at) : Loc.T("Conferindo os bônus agora…"), 12, muted: true);
        text.VerticalAlignment = VerticalAlignment.Center;
        row.Children.Add(text);
        var now = new Button { Content = Loc.T("Conferir agora"), Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(12, 0, 0, 0), FontSize = 12, IsEnabled = next is not null };
        now.Click += (_, _) => _module.Bonus.CheckNow();
        row.Children.Add(now);
        return row;
    }

    private void Redraw()
    {
        if (_board is null || _boardKick != _kick || _menuOpen) return;
        _body.Content = Build(_board);
    }

    /// <summary>Aba escolhida na cor da plataforma (roxo Twitch, verde Kick); a outra fica no estilo comum.</summary>
    private void PaintTabs()
    {
        Paint(_twitchTab, !_kick, TwitchColor, Brushes.White);
        Paint(_kickTab, _kick, KickColor, KickText);

        static void Paint(Button tab, bool selected, Brush background, Brush foreground)
        {
            if (selected)
            {
                tab.Background = background;
                tab.Foreground = foreground;
                tab.BorderBrush = background;
            }
            else
            {
                tab.ClearValue(Control.BackgroundProperty);
                tab.ClearValue(Control.ForegroundProperty);
                tab.ClearValue(Control.BorderBrushProperty);
            }
        }
    }

    private UIElement Build(LiveBoard board)
    {
        if (board.Rows.Count == 0)
            return Empty(_kick ? Loc.T("Nenhum canal da Kick neste perfil. ⋯ do perfil → Kick (bônus de live)…")
                : Loc.T("Nenhum canal da Twitch neste perfil. ⋯ do perfil → Twitch (bônus de live)…"));

        var stack = new StackPanel();
        if (NextCheck(board) is { } check) stack.Children.Add(check);
        stack.Children.Add(Table(board));
        if (RecentBonus() is { } recent) stack.Children.Add(recent);

        var legend = Label(board.Accounts.Count == 0
            ? (_kick ? Loc.T("Nenhuma conta deste perfil está com a Kick conectada: só dá para ver quem está ao vivo.")
                     : Loc.T("Nenhuma conta deste perfil está com a Twitch conectada: só dá para ver quem está ao vivo."))
            : Loc.T("▶ = a conta está assistindo essa live agora (2 por conta). Os pontos sobem 10 a cada 5 min assistidos (sub: o dobro)."),
            11, muted: true);
        if (board.Accounts.Count > 0) legend.Text += " " + Loc.T("Clique nos pontos de uma conta para gastar naquele canal.") + "\n"
            + Loc.T("Bônus automático: quando a conta junta pontos bastantes em qualquer canal da lista, ao vivo ou não, o app resgata a recompensa mais longa que eles pagam. Alguns canais só aceitam com a live no ar. As horas acumulam no jogo. Só mexe nos bônus do PokeIdle.");
        legend.Margin = new Thickness(2, 10, 0, 0);
        legend.TextWrapping = TextWrapping.Wrap;
        stack.Children.Add(legend);
        return stack;
    }

    /// <summary>Um cartão por conta: nome, total de pontos em destaque e as lives que ela assiste agora.</summary>
    private UIElement AccountCards(LiveBoard board)
    {
        var accent = _kick ? KickColor : TwitchColor;
        var wrap = new WrapPanel { Margin = new Thickness(0, 0, 0, 14) };
        for (var a = 0; a < board.Accounts.Count; a++)
        {
            var watching = board.Rows.Where(r => r.Cells[a].Watching).Select(r => r.Channel).ToList();
            var inner = new StackPanel();
            inner.Children.Add(Label(board.Accounts[a], 12, bold: true, muted: true));
            var total = Label(board.Totals[a].ToString("N0", Loc.Culture), 24, bold: true);
            total.Margin = new Thickness(0, 2, 0, 0);
            inner.Children.Add(total);
            inner.Children.Add(Label(Loc.T("pontos no total"), 11, muted: true));
            var now = Label(watching.Count == 0 ? Loc.T("sem live agora") : "▶ " + string.Join(", ", watching), 12,
                bold: watching.Count > 0, color: watching.Count > 0 ? "Yellow" : null, muted: watching.Count == 0);
            now.Margin = new Thickness(0, 8, 0, 0);
            now.TextTrimming = TextTrimming.CharacterEllipsis;
            inner.Children.Add(now);

            var card = new Border
            {
                CornerRadius = new CornerRadius(10),
                Padding = new Thickness(14, 10, 14, 12),
                Margin = new Thickness(0, 0, 10, 10),
                MinWidth = 170,
                MaxWidth = 240,
                BorderThickness = new Thickness(3, 0, 0, 0),
                BorderBrush = accent,
                Child = inner,
            };
            card.SetResourceReference(Border.BackgroundProperty, "Card");
            wrap.Children.Add(card);
        }
        return wrap;
    }

    /// <summary>A tabela: cabeçalho, uma linha por canal (alternando o fundo) e o total; colunas alinhadas entre as linhas.</summary>
    private UIElement Table(LiveBoard board)
    {
        var rows = new StackPanel();
        Grid.SetIsSharedSizeScope(rows, true);

        var header = Row(board.Accounts.Count);
        Put(header, 0, Label(Loc.T("CANAL"), 11, bold: true, muted: true));
        Put(header, 1, Label(Loc.T("STATUS"), 11, bold: true, muted: true));
        for (var a = 0; a < board.Accounts.Count; a++) Put(header, 2 + a, AccountHeader(board.Accounts[a]));
        rows.Children.Add(Line(header, "Field"));

        for (var i = 0; i < board.Rows.Count; i++)
        {
            var line = board.Rows[i];
            var grid = Row(board.Accounts.Count);
            Put(grid, 0, Label(line.Channel, 14, bold: line.Live, muted: !line.Live && line.Cells.All(c => !c.Watching)));
            Put(grid, 1, line.Live ? LivePill() : Label(Loc.T("offline"), 12, muted: true));
            for (var a = 0; a < line.Cells.Count; a++) Put(grid, 2 + a, Right(Clickable(Balance(line.Cells[a]), line.Channel, board.Accounts[a], line.Cells[a].Balance)));
            rows.Children.Add(Line(grid, i % 2 == 1 ? "HoverGlow" : null));
        }

        if (board.Accounts.Count > 0)
        {
            var total = Row(board.Accounts.Count);
            Put(total, 0, Label(Loc.T("Total"), 13, bold: true));
            for (var a = 0; a < board.Totals.Count; a++) Put(total, 2 + a, Right(Label(board.Totals[a].ToString("N0", Loc.Culture), 14, bold: true)));
            var totalLine = Line(total, "Field");
            totalLine.BorderThickness = new Thickness(0, 1, 0, 0);
            totalLine.SetResourceReference(Border.BorderBrushProperty, "Pill");
            rows.Children.Add(totalLine);
        }

        var card = new Border { CornerRadius = new CornerRadius(10), Padding = new Thickness(0, 0, 0, 0), Child = rows, ClipToBounds = true };
        card.SetResourceReference(Border.BackgroundProperty, "Card");
        return card;
    }

    private bool _menuOpen;

    /// <summary>Alto da coluna de uma conta: o nome, o bônus que ela resgata sozinha neste site (clique para trocar) e como está indo.</summary>
    private UIElement AccountHeader(string login)
    {
        var kick = _kick;
        var chosen = _module.BonusDe(login, kick);
        var stack = new StackPanel { HorizontalAlignment = HorizontalAlignment.Stretch };
        stack.Children.Add(Right(Label(login.ToUpperInvariant(), 11, bold: true, muted: true)));
        var button = new Button
        {
            Content = $"{NameOf(chosen)} ▾", Padding = new Thickness(10, 3, 10, 3), Margin = new Thickness(0, 6, 0, 0), FontSize = 12,
            HorizontalAlignment = HorizontalAlignment.Right,
            ToolTip = Loc.T("O bônus que {0} resgata sozinha na {1}", login, kick ? "Kick" : "Twitch"),
        };
        if (chosen != LiveBonusKind.None)
        {
            button.SetResourceReference(Control.BackgroundProperty, "Green");
            button.SetResourceReference(Control.ForegroundProperty, "Outline");
        }
        button.Click += (_, _) =>
        {
            var menu = new ContextMenu { PlacementTarget = button, Placement = PlacementMode.Bottom };
            foreach (var kind in new[] { LiveBonusKind.Xp, LiveBonusKind.Capture, LiveBonusKind.Shiny, LiveBonusKind.None })
            {
                var item = new MenuItem { Header = (kind == chosen ? "✓ " : "    ") + LongNameOf(kind) };
                item.Click += (_, _) => { _menuOpen = false; _module.EscolherBonus(login, kick, kind); Redraw(); };
                menu.Items.Add(item);
            }
            menu.Closed += (_, _) => _menuOpen = false;
            _menuOpen = true;
            menu.IsOpen = true;
        };
        stack.Children.Add(button);
        var status = Label(_module.SituacaoDe(login, kick) ?? (chosen == LiveBonusKind.None ? Loc.T("desligado") : ""), 10, muted: true);
        status.Margin = new Thickness(0, 4, 0, 0);
        status.TextWrapping = TextWrapping.Wrap;
        status.TextAlignment = TextAlignment.Right;
        status.MaxWidth = 130;
        stack.Children.Add(Right(status));
        return stack;
    }

    private static string NameOf(LiveBonusKind kind) => kind switch
    {
        LiveBonusKind.Xp => "XP",
        LiveBonusKind.Capture => Loc.T("Captura"),
        LiveBonusKind.Shiny => "Shiny",
        _ => Loc.T("Bônus: não"),
    };

    private static string LongNameOf(LiveBonusKind kind) => kind switch
    {
        LiveBonusKind.Xp => Loc.T("Sempre resgatar XP"),
        LiveBonusKind.Capture => Loc.T("Sempre resgatar Captura"),
        LiveBonusKind.Shiny => Loc.T("Sempre resgatar Shiny"),
        _ => Loc.T("Não resgatar sozinho"),
    };

    /// <summary>Os últimos resgates automáticos deste site.</summary>
    private UIElement? RecentBonus()
    {
        var events = _module.Bonus.Events.Where(e => e.Kick == _kick).Take(8).ToList();
        if (events.Count == 0) return null;
        var stack = new StackPanel { Margin = new Thickness(2, 16, 0, 0) };
        stack.Children.Add(Label(Loc.T("Últimos resgates"), 13, bold: true));
        foreach (var e in events)
        {
            var when = e.At.Date == DateTime.Today ? e.At.ToString("HH:mm") : e.At.ToString("dd/MM HH:mm");
            var line = Label(e.Ok ? Loc.T("{0}  {1}: {2} em {3}, {4} pontos", when, e.Account, e.Title, e.Channel, e.Cost.ToString("N0", Loc.Culture))
                : Loc.T("{0}  {1}: {2} em {3}", when, e.Account, e.Problem ?? "", e.Channel), 12, color: e.Ok ? null : "Err");
            line.Margin = new Thickness(0, 4, 0, 0);
            line.TextWrapping = TextWrapping.Wrap;
            stack.Children.Add(line);
        }
        return stack;
    }

    /// <summary>O saldo vira botão: abre as recompensas daquele canal com o login daquela conta.</summary>
    private UIElement Clickable(UIElement balance, string channel, string account, int? points)
    {
        if (points is null) return balance;
        var button = new Button
        {
            Content = balance, Padding = new Thickness(6, 2, 6, 2), Style = (Style)Application.Current.Resources["IconButton"],
            ToolTip = Loc.T("Gastar pontos de {0} em {1}", account, channel),
        };
        button.Click += async (_, _) =>
        {
            var kick = _kick;
            var (host, profile) = _module.SessaoDe(account, kick);
            if (profile is not null) await _rewards.OpenAsync(host, profile, account, channel, kick, points.Value);
        };
        return button;
    }

    /// <summary>Saldo da conta no canal: selo amarelo quando ela está assistindo; traço quando não deu para ler.</summary>
    private static UIElement Balance(LiveBoardCell cell)
    {
        var value = cell.Balance is { } b ? b.ToString("N0", Loc.Culture) : "—";
        if (!cell.Watching) return Label(value, 14, muted: cell.Balance is null or 0);
        var text = Label("▶ " + value, 13, bold: true, color: "YellowText");
        var pill = new Border { CornerRadius = new CornerRadius(9), Padding = new Thickness(8, 1, 8, 2), Child = text };
        pill.SetResourceReference(Border.BackgroundProperty, "Yellow");
        return pill;
    }

    private static UIElement LivePill()
    {
        var text = Label("● " + Loc.T("AO VIVO"), 11, bold: true, color: "Outline");
        var pill = new Border { CornerRadius = new CornerRadius(9), Padding = new Thickness(8, 2, 8, 2), Child = text, HorizontalAlignment = HorizontalAlignment.Left };
        pill.SetResourceReference(Border.BackgroundProperty, "Green");
        return pill;
    }

    private static Grid Row(int accounts)
    {
        var grid = new Grid();
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto, SharedSizeGroup = "channel" });
        grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto, SharedSizeGroup = "status" });
        for (var a = 0; a < accounts; a++)
            grid.ColumnDefinitions.Add(new ColumnDefinition { Width = GridLength.Auto, SharedSizeGroup = "account" + a });
        return grid;
    }

    private static Border Line(Grid grid, string? background)
    {
        var line = new Border { Padding = new Thickness(16, 8, 16, 8), Child = grid };
        if (background is not null) line.SetResourceReference(Border.BackgroundProperty, background);
        return line;
    }

    private static void Put(Grid grid, int column, UIElement element)
    {
        if (element is FrameworkElement fe) fe.VerticalAlignment = VerticalAlignment.Center;
        var cell = new Border { Margin = new Thickness(column == 0 ? 0 : 22, 0, 0, 0), Child = element, MinWidth = column == 0 ? 130 : 0 };
        if (column >= 2)
        {
            // cada conta na sua coluna, com uma linha separando (as margens negativas fazem a linha ir de uma ponta à outra da fileira)
            cell.MinWidth = 132;
            cell.Margin = new Thickness(column == 2 ? 14 : 0, -8, 0, -8);
            cell.Padding = new Thickness(10, 8, 12, 8);
            cell.BorderThickness = new Thickness(1, 0, 0, 0);
            cell.SetResourceReference(Border.BorderBrushProperty, "Pill");
        }
        Grid.SetColumn(cell, column);
        grid.Children.Add(cell);
    }

    private static UIElement Right(UIElement element)
    {
        if (element is FrameworkElement fe) fe.HorizontalAlignment = HorizontalAlignment.Right;
        return element;
    }

    private static UIElement Empty(string text)
    {
        var label = Label(text, 13, muted: true);
        label.TextWrapping = TextWrapping.Wrap;
        var card = new Border { CornerRadius = new CornerRadius(10), Padding = new Thickness(18), Child = label };
        card.SetResourceReference(Border.BackgroundProperty, "Card");
        return card;
    }

    private static TextBlock Label(string text, double size, bool bold = false, bool muted = false, string? color = null)
    {
        var block = new TextBlock { Text = text, FontSize = size, FontWeight = bold ? FontWeights.Bold : FontWeights.Normal };
        block.SetResourceReference(TextBlock.ForegroundProperty, color ?? (muted ? "Muted" : "Text"));
        return block;
    }

    private static Button TabButton(string text) => new()
    {
        Content = text,
        Margin = new Thickness(0, 0, 8, 0),
        Padding = new Thickness(18, 6, 18, 6),
        FontWeight = FontWeights.Bold,
        MinWidth = 90,
    };

    private static SolidColorBrush Frozen(byte r, byte g, byte b)
    {
        var brush = new SolidColorBrush(Color.FromRgb(r, g, b));
        brush.Freeze();
        return brush;
    }
}
