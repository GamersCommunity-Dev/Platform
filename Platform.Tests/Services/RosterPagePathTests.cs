using Platform.Consumer.Integration;

namespace Platform.Tests.Services;

public class RosterPagePathTests
{
    private const string Id = "66666666-6666-6666-6666-666666666666";

    private static readonly string[] Games = ["/chess-arena", "/world-of-warcraft", "/league-of-legends"];

    [Theory]
    [InlineData("wow:guild:" + Id, "/world-of-warcraft/guilds/" + Id)]
    [InlineData("lol:team:" + Id, "/league-of-legends/teams/" + Id)]
    [InlineData("chess-arena:team:" + Id, "/chess-arena/teams/" + Id)]
    [InlineData("xyz:team:" + Id, null)]
    [InlineData("lol:clan:" + Id, null)]
    [InlineData("lol:team:not-an-id", null)]
    [InlineData("lol", null)]
    [InlineData(null, null)]
    public void Key_gives_the_page_of_the_roster(string? key, string? expected) =>
        Assert.Equal(expected, RosterPagePath.Resolve(key, Games));

    [Fact]
    public void Shared_initials_give_no_page() =>
        Assert.Null(RosterPagePath.Resolve("ca:team:" + Id, ["/chess-arena", "/card-academy"]));
}
