import { HttpClient, provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { inject, signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { errorInterceptor } from "@core/interceptors/error.interceptor";
import { Game } from "@features/games/models/game.model";
import { GamesStore } from "@features/games/stores/games.store";
import { UsersStore } from "@features/users/stores/users.store";
import { GC_ENVIRONMENT } from "@gamerscommunity-dev/gc-sdk";
import { GameLinkCardMatch, GameLinkCards, LinkCard } from "@gamerscommunity-dev/gc-ui";
import { NbToastrService } from "@nebular/theme";
import { environment } from "environments/environment";
import { firstValueFrom } from "rxjs";
import { LinkCardsService } from "./link-cards.service";
import { LOAD_GAME_LINK_CARDS } from "./load-game-link-cards";

describe("LinkCardsService", () => {
    const ID = "0f8fad5b-d9cb-469f-a165-70867728950e";
    const USER = `${environment.apiUrl}/platform/users/${ID}`;
    const account = signal<string | null>("me");
    const available = signal(true);
    const game = new Game(
        1,
        "Chess Arena",
        "/chess-arena",
        "http://chess.test/logo.png",
        1,
        { url: "http://chess.test", remote: "chess", module: "./Routes", export: "chessRoutes" },
        [],
        null,
    );
    const chess: GameLinkCards = {
        providers: [],
        match: (path) =>
            path.startsWith("/clubs/")
                ? {
                      type: "Club",
                      load: (): ReturnType<GameLinkCardMatch["load"]> => {
                          const http = inject(HttpClient);
                          return firstValueFrom(http.get<{ name: string }>(`http://chess.test/api${path}`)).then(
                              ({ name }) => ({ title: name, visual: { kind: "icon", icon: "page" } }),
                          );
                      },
                  }
                : null,
    };

    let service: LinkCardsService;
    let http: HttpTestingController;
    let toastr: jasmine.SpyObj<NbToastrService>;
    let load: jasmine.Spy;

    beforeEach(() => {
        account.set("me");
        available.set(true);
        toastr = jasmine.createSpyObj("NbToastrService", ["warning", "danger"]);
        load = jasmine.createSpy("load").and.resolveTo(chess);
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
                { provide: GC_ENVIRONMENT, useValue: { apiUrl: environment.apiUrl, assetsBaseUrl: "" } },
                { provide: NbToastrService, useValue: toastr },
                { provide: UsersStore, useValue: { account } },
                {
                    provide: GamesStore,
                    useValue: {
                        loading: signal(false),
                        gameTypes: {
                            hasValue: (): boolean => true,
                            value: (): { games: Game[] }[] => [{ games: [game] }],
                        },
                        isAvailable: (): boolean => available(),
                    },
                },
                { provide: LOAD_GAME_LINK_CARDS, useValue: load },
            ],
        });
        service = TestBed.inject(LinkCardsService);
        http = TestBed.inject(HttpTestingController);
        TestBed.tick();
    });

    afterEach(() => http.verify());

    async function clubCard(answer: (path: string) => void): Promise<LinkCard | null> {
        const card = service.resolve("/chess-arena/clubs/7");
        await new Promise((resolve) => setTimeout(resolve));
        answer("http://chess.test/api/clubs/7");
        return card;
    }

    it("reads a player once for every message that names them", async () => {
        const cards = [service.resolve(`/users/${ID}`), service.resolve(`/users/${ID}?from=chat`)];
        http.expectOne(USER).flush({ id: 2, publicId: ID, nickname: "Ada", discriminator: "0042", avatarUrl: "a.png" });

        const [first, second] = await Promise.all(cards);

        expect(first).toEqual(jasmine.objectContaining({ title: "Ada", suffix: "#0042" }));
        expect(second).toBe(first);
    });

    it("reads again when the account changes", async () => {
        const answer = { id: 2, publicId: ID, nickname: "Ada", discriminator: "0042", avatarUrl: "" };
        const before = service.resolve(`/users/${ID}`);
        http.expectOne(USER).flush(answer);
        await before;

        account.set(null);
        TestBed.tick();
        const after = service.resolve(`/users/${ID}`);
        http.expectOne(USER).flush(answer);
        await after;
    });

    it("lets a game describe its own page", async () => {
        const card = await clubCard((url) => http.expectOne(url).flush({ name: "Kings" }));

        expect(card).toEqual({
            type: "Club",
            game: { title: "Chess Arena", iconUrl: "http://chess.test/logo.png" },
            title: "Kings",
            visual: { kind: "icon", icon: "page" },
        });
    });

    for (const [status, state] of [
        [404, "missing"],
        [403, "locked"],
    ] as const) {
        it(`explains a ${status} on the card, without a toast`, async () => {
            const card = await clubCard((url) => http.expectOne(url).flush(null, { status, statusText: "No" }));

            expect(card?.state).toBe(state);
            expect(card?.type).toBe("Club");
            expect(toastr.warning).not.toHaveBeenCalled();
        });
    }

    it("shows the game when its page cannot be read, and asks again later", async () => {
        const down = await clubCard((url) => http.expectOne(url).flush(null, { status: 500, statusText: "Down" }));
        const up = await clubCard((url) => http.expectOne(url).flush({ name: "Kings" }));

        expect(down?.title).toBe("Chess Arena");
        expect(up?.title).toBe("Kings");
        expect(toastr.danger).not.toHaveBeenCalled();
    });

    it("shows the game alone when it is closed, describes nothing, or has no card for the page", async () => {
        expect((await service.resolve("/chess-arena"))?.title).toBe("Chess Arena");

        available.set(false);
        load.calls.reset();
        expect((await service.resolve("/chess-arena/clubs/8"))?.title).toBe("Chess Arena");
        expect(load).not.toHaveBeenCalled();
    });

    it("has no card for the other pages", async () => {
        expect(await service.resolve("/home")).toBeNull();
        expect(await service.resolve("/moderation/reports")).toBeNull();
        expect(await service.resolve("/chess-arenas")).toBeNull();
    });
});
