using GamersCommunity.Core.Exceptions;
using GamersCommunity.Core.LinkCards;
using GamersCommunity.Core.Rabbit;
using Microsoft.EntityFrameworkCore;
using Platform.Database.Context;

namespace Platform.Consumer.Services;

/// <summary>
/// Cards of the pages of the site itself, described the way a game describes its own: for the chats, and for Discord
/// and the like.
/// </summary>
public sealed class LinkCardProvider(GamersCommunityDbContext context) : IGameLinkCardProvider
{
    public async Task<GameLinkCard?> FindAsync(string path, BusMessage message, CancellationToken ct = default) =>
        path.Split('/') is ["", var page, var id] && Guid.TryParse(id, out var publicId)
            ? page switch
            {
                "users" => await UserAsync(publicId, ct),
                "events" => await EventAsync(publicId, ct),
                _ => null,
            }
            : null;

    private async Task<GameLinkCard> UserAsync(Guid publicId, CancellationToken ct)
    {
        var user = await context.Users.AsNoTracking()
            .Where(u => u.PublicId == publicId && u.DeletedAt == null)
            .Select(u => new { u.Nickname, u.Discriminator, u.AvatarUrl })
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("NOT_FOUND", "Cannot find ressource");

        return new GameLinkCard
        {
            Kind = Text("Player", "Joueur"),
            Title = user.Nickname,
            Suffix = $"#{user.Discriminator}",
            ImageUrl = string.IsNullOrEmpty(user.AvatarUrl) ? null : user.AvatarUrl,
            Line = Text("Community profile", "Profil de la communauté"),
        };
    }

    private async Task<GameLinkCard> EventAsync(Guid publicId, CancellationToken ct)
    {
        var ev = await context.Events.AsNoTracking()
            .Where(e => e.PublicId == publicId)
            .Select(e => new { e.Title, e.BeginDate, e.Image })
            .FirstOrDefaultAsync(ct)
            ?? throw new NotFoundException("NOT_FOUND", "Cannot find ressource");

        return new GameLinkCard
        {
            Kind = Text("Event", "Événement"),
            Title = ev.Title,
            ImageUrl = string.IsNullOrEmpty(ev.Image) ? null : ev.Image,
            Date = new GameLinkCardDate(DateTime.SpecifyKind(ev.BeginDate, DateTimeKind.Utc)),
        };
    }

    private static Dictionary<string, string> Text(string en, string fr) => new() { ["en"] = en, ["fr"] = fr };
}
