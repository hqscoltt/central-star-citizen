using System.Text;
using System.Text.Json;

namespace CentralStarCitizen;

/// <summary>Mesmas regras do programa: uma revisão só vale enquanto o texto em inglês for o mesmo.</summary>
public static class Revisions
{
    public static Dictionary<string, string> Load(string folder)
    {
        var file = Path.Combine(folder, "revisoes.json");
        var english = Path.Combine(folder, "cache", "english.ini");
        var result = new Dictionary<string, string>();
        if (!File.Exists(file) || !File.Exists(english)) return result;

        using var json = JsonDocument.Parse(File.ReadAllText(file));
        var source = new Dictionary<string, string>();
        foreach (var line in File.ReadLines(english))
        {
            var i = line.IndexOf('=');
            if (i > 0) source[Key(line[..i])] = line[(i + 1)..];
        }
        foreach (var item in json.RootElement.EnumerateObject())
        {
            if (item.Value.ValueKind != JsonValueKind.Object ||
                !item.Value.TryGetProperty("en", out var en) || !item.Value.TryGetProperty("pt", out var pt)) continue;
            var text = pt.GetString();
            if (!string.IsNullOrWhiteSpace(text) && source.TryGetValue(item.Name, out var now) && now == en.GetString())
                result[item.Name] = text.Replace("\r\n", "\\n").Replace("\n", "\\n");
        }
        return result;
    }

    /// <summary>Troca só as linhas revisadas. BOM, ordem e quebras de linha ficam iguais.</summary>
    public static int Apply(string iniFile, IReadOnlyDictionary<string, string> revisions, CancellationToken ct = default)
    {
        if (revisions.Count == 0) return 0;
        var original = new UTF8Encoding(false).GetString(File.ReadAllBytes(iniFile)); // o BOM continua no texto
        var lines = original.Split('\n');
        var applied = 0;
        for (var n = 0; n < lines.Length; n++)
        {
            var i = lines[n].IndexOf('=');
            if (i <= 0 || !revisions.TryGetValue(Key(lines[n][..i]), out var text)) continue;
            lines[n] = lines[n][..(i + 1)] + text + (lines[n].EndsWith('\r') ? "\r" : "");
            applied++;
        }
        var updated = string.Join('\n', lines);
        if (updated == original) return applied;
        ct.ThrowIfCancellationRequested();
        var temp = iniFile + ".central.tmp";
        File.WriteAllText(temp, updated, new UTF8Encoding(false));
        File.Move(temp, iniFile, true);
        return applied;
    }

    private static string Key(string raw)
    {
        raw = raw.TrimStart('\uFEFF');
        return raw.EndsWith(",P", StringComparison.Ordinal) ? raw[..^2] : raw;
    }
}
