namespace Platform.Consumer.Integration;

/// <summary>
/// Finds the page of the guild or team behind a managed Whispers channel.
/// </summary>
public static class RosterPagePath
{
    /// <summary>
    /// Shell path of the roster page, or null when the key or its game is unknown. Keys read
    /// <c>{game}:{guild|team}:{publicId}</c>, where the game is either its slug or the initials of its slug
    /// (<c>chess-arena</c> or <c>ca</c>). Initials shared by several games give no page rather than a wrong one.
    /// </summary>
    public static string? Resolve(string? managedKey, IReadOnlyCollection<string> gameUrls)
    {
        if (managedKey?.Split(':') is not [var game, var kind, var id] || !Guid.TryParse(id, out var publicId))
            return null;

        var section = kind.ToLowerInvariant() switch
        {
            "guild" => "guilds",
            "team" => "teams",
            _ => null,
        };
        if (section is null)
            return null;

        var slugs = gameUrls.Select(url => url.Trim('/')).ToList();
        var matches = slugs.Where(slug => slug.Equals(game, StringComparison.OrdinalIgnoreCase)).ToList();
        if (matches.Count == 0)
            matches = slugs.Where(slug => Initials(slug).Equals(game, StringComparison.OrdinalIgnoreCase)).ToList();

        return matches.Count == 1 ? $"/{matches[0]}/{section}/{publicId:D}" : null;
    }

    private static string Initials(string slug) =>
        string.Concat(slug.Split('-', StringSplitOptions.RemoveEmptyEntries).Select(word => word[0]));
}
