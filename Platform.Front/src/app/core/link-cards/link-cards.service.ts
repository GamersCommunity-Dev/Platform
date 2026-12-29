import { HttpClient, HttpErrorResponse, HttpEvent, HttpHandler } from "@angular/common/http";
import {
    createEnvironmentInjector,
    effect,
    EnvironmentInjector,
    inject,
    Injectable,
    runInInjectionContext,
} from "@angular/core";
import { toObservable } from "@angular/core/rxjs-interop";
import { SILENT_ERRORS } from "@core/interceptors/error.interceptor";
import { Game } from "@features/games/models/game.model";
import { GamesStore } from "@features/games/stores/games.store";
import { toGameRootPath } from "@features/games/utils/game-url.util";
import { UsersStore } from "@features/users/stores/users.store";
import { GameLinkCards, LinkCard, LinkCardSource } from "@gamerscommunity-dev/gc-ui";
import { filter, firstValueFrom, Observable } from "rxjs";
import { CardReader } from "./card-reader.model";
import { LOAD_GAME_LINK_CARDS } from "./load-game-link-cards";
import { shellLinkCards } from "./shell-link-cards";

const KEPT_MS = 60_000;

/** Finds the card of any page of the site, for the chats of the shell and of the games. */
@Injectable({ providedIn: "root" })
export class LinkCardsService implements LinkCardSource {
    private readonly games = inject(GamesStore);
    private readonly users = inject(UsersStore);
    private readonly injector = inject(EnvironmentInjector);
    private readonly loadGameLinkCards = inject(LOAD_GAME_LINK_CARDS);
    private readonly gamesReady = toObservable(this.games.loading).pipe(filter((loading) => !loading));
    private readonly shell = this.createReader(shellLinkCards);
    private readonly remotes = new Map<string, Promise<CardReader | null>>();
    private readonly cards = new Map<string, { card: Promise<LinkCard | null>; until: number }>();

    public constructor() {
        // A page may open for one account and not for another.
        effect(() => {
            this.users.account();
            this.cards.clear();
        });
    }

    public resolve(path: string): Promise<LinkCard | null> {
        const page = path.replace(/[?#].*$/, "").replace(/(.)\/+$/, "$1");
        const known = this.cards.get(page);
        if (known && known.until > Date.now()) {
            return known.card;
        }

        const card = this.read(page);
        this.cards.set(page, { card, until: Date.now() + KEPT_MS });
        return card;
    }

    private async read(page: string): Promise<LinkCard | null> {
        const own = await this.readWith(this.shell, page, page);
        if (own) {
            return own;
        }

        await firstValueFrom(this.gamesReady);
        const game = this.findGame(page);
        if (!game) {
            return null;
        }

        const root = toGameRootPath(game.urlValue);
        const reader = this.games.isAvailable(game.urlValue) ? await this.remote(game) : null;
        const card = reader && (await this.readWith(reader, page.slice(root.length) || "/", page, game));
        return card ?? this.gameCard(game);
    }

    private async readWith(reader: CardReader, path: string, page: string, game?: Game): Promise<LinkCard | null> {
        const match = reader.cards.match(path);
        if (!match) {
            return null;
        }

        const common = { type: match.type, ...(game ? { game: { title: game.title, iconUrl: game.logoUrl } } : {}) };
        try {
            return { ...common, ...(await runInInjectionContext(reader.injector, () => match.load())) };
        } catch (error) {
            const status = error instanceof HttpErrorResponse ? error.status : 0;
            if (status === 400 || status === 404) {
                return {
                    ...common,
                    title: $localize`:@@core.links.missing:This page no longer exists`,
                    visual: { kind: "icon", icon: "missing" },
                    state: "missing",
                };
            }
            if (status === 401 || status === 403) {
                return {
                    ...common,
                    title: $localize`:@@core.links.locked:Restricted page`,
                    line: $localize`:@@core.links.lockedLine:Not everyone can open it.`,
                    visual: { kind: "icon", icon: "lock" },
                    state: "locked",
                };
            }

            // Nothing is known about the page: the next chat that shows it asks again.
            this.cards.delete(page);
            return game ? null : { ...common, title: match.type, visual: { kind: "icon", icon: "page" } };
        }
    }

    private findGame(page: string): Game | undefined {
        const types = this.games.gameTypes.hasValue() ? this.games.gameTypes.value() : [];
        return types
            .flatMap((type) => type.games)
            .find((game) => {
                const root = toGameRootPath(game.urlValue);
                return page === root || page.startsWith(`${root}/`);
            });
    }

    private gameCard(game: Game): LinkCard {
        return {
            type: $localize`:@@core.links.type.game:Game`,
            title: game.title,
            visual: { kind: "image", url: game.logoUrl, shape: "rounded" },
        };
    }

    private remote(game: Game): Promise<CardReader | null> {
        let reader = this.remotes.get(game.urlValue);
        if (!reader) {
            reader = this.loadGameLinkCards(game.front).then((cards) => cards && this.createReader(cards));
            this.remotes.set(game.urlValue, reader);
        }
        return reader;
    }

    /** A card explains a failure by itself, so its calls raise no toast and send nobody to the login page. */
    private createReader(cards: GameLinkCards): CardReader {
        const handler = this.injector.get(HttpHandler);
        const silent = new HttpClient({
            handle: (request): Observable<HttpEvent<unknown>> =>
                handler.handle(request.clone({ context: request.context.set(SILENT_ERRORS, true) })),
        });
        return {
            cards,
            injector: createEnvironmentInjector(
                [...cards.providers, { provide: HttpClient, useValue: silent }],
                this.injector,
            ),
        };
    }
}
