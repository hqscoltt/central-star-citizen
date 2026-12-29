using StarTranslator.Plugins;

namespace CentralStarCitizen;

public sealed class CentralPlugin : IStarTranslatorPlugin, IPluginPageProvider
{
    private static readonly string Folder =
        Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "central-star-citizen");

    private IPluginHost _host = null!;
    private readonly PageText _status = new("As revisões entram na próxima instalação da tradução.") { Muted = true };

    public void Initialize(IPluginHost host)
    {
        _host = host;
        if (!Directory.Exists(Folder)) _status.Text = "Abra o programa Central Star Citizen uma vez para ele criar a pasta de revisões.";
    }

    public Task OnTranslationInstalledAsync(IReadOnlyList<InstalledChannel> channels, CancellationToken ct) => Task.Run(() =>
    {
        // No StarStrings o arquivo é em inglês: não misturar.
        var targets = channels.Where(c => c.Language == "portuguese_(brazil)").ToList();
        var revisions = Revisions.Load(Folder);
        if (targets.Count == 0 || revisions.Count == 0)
        {
            _status.Text = targets.Count == 0 ? "Nada a fazer: a instalação foi em inglês." : "Nenhuma revisão válida na Central.";
            return;
        }
        foreach (var channel in targets)
        {
            var applied = Revisions.Apply(channel.LocalizationFile, revisions, ct);
            _host.Log($"{channel.Channel}: {applied} revisões da Central aplicadas.", PluginLogLevel.Success);
        }
        _status.Text = $"{revisions.Count} revisões aplicadas às {DateTime.Now:HH:mm}.";
    }, ct);

    public PluginPage CreatePage() => new PluginPage("Central SC")
        .Add(new PageHeading("Revisões da Central"))
        .Add(new PageText("Corrija os textos no programa Central Star Citizen, na tela Revisão. Este plugin coloca as correções no jogo sempre que o Star Translator instala ou atualiza a tradução."))
        .Add(_status)
        .Add(new PageButton("Instalar tradução e aplicar", _ => { _host.RequestInstall(); return Task.CompletedTask; }));

    public void Dispose() { }
}
