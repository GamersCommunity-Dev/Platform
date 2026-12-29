import { HttpClient, HttpContext, HttpErrorResponse } from "@angular/common/http";
import { inject, Injectable, LOCALE_ID } from "@angular/core";
import { SILENT_ERRORS } from "@core/interceptors/error.interceptor";
import { pickLocalized } from "@features/notifications/utils/notification-copy.util";
import { environment } from "environments/environment";
import { catchError, forkJoin, map, Observable, of, timeout } from "rxjs";
import { GameAgendaDto } from "../dto/game-agenda.dto";
import { Agenda, EMPTY_AGENDA } from "../models/agenda.model";
import { Game } from "../models/game.model";
import { toGameApiSegment, toGameRootPath } from "../utils/game-url.util";

/** Asks each game what its player has planned. The games write the texts: the shell knows nothing of them. */
@Injectable({ providedIn: "root" })
export class GameAgendaService {
    private readonly http = inject(HttpClient);
    private readonly locale = inject(LOCALE_ID);

    public list(games: Game[]): Observable<Agenda> {
        if (games.length === 0) {
            return of(EMPTY_AGENDA);
        }

        return forkJoin(games.map((game) => this.listGame(game))).pipe(
            map((agendas) => ({
                outings: agendas.flatMap((agenda) => agenda.outings).sort(bySoonest),
                requests: agendas.flatMap((agenda) => agenda.requests).sort(bySoonest),
                unavailableGames: agendas.flatMap((agenda) => agenda.unavailableGames),
            })),
        );
    }

    /** The page explains a refusal itself. */
    public answer(game: Game, publicId: string, accept: boolean): Observable<unknown> {
        return this.http.post(this.actionURL(game, "Answer"), { publicId, accept }, { context: silent() });
    }

    private listGame(game: Game): Observable<Agenda> {
        return this.http.post<GameAgendaDto>(this.actionURL(game, "ListMine"), {}, { context: silent() }).pipe(
            timeout(4000),
            map((dto) => this.toAgenda(game, dto)),
            catchError((error: unknown) =>
                // A game without outings has no agenda at all.
                of(
                    error instanceof HttpErrorResponse && error.status === 404
                        ? EMPTY_AGENDA
                        : { ...EMPTY_AGENDA, unavailableGames: [game.title] },
                ),
            ),
        );
    }

    private toAgenda(game: Game, dto: GameAgendaDto): Agenda {
        const root = toGameRootPath(game.urlValue);
        return {
            outings: dto.outings.map((outing) => ({
                game,
                publicId: outing.publicId,
                title: this.text(outing.title),
                details: pickLocalized(outing.details, this.locale),
                begin: outing.begin,
                end: outing.end,
                link: `${root}${outing.path}`,
                status: this.text(outing.status),
                confirmed: outing.confirmed,
            })),
            requests: dto.requests.map((request) => ({
                game,
                publicId: request.publicId,
                title: this.text(request.title),
                details: pickLocalized(request.details, this.locale),
                begin: request.begin,
                end: request.end,
                link: `${root}${request.path}`,
                linkLabel: this.text(request.pathLabel),
            })),
            unavailableGames: [],
        };
    }

    private text(texts: Record<string, string>): string {
        return pickLocalized(texts, this.locale) ?? "";
    }

    private actionURL(game: Game, action: string): string {
        return `${environment.apiUrl}/${toGameApiSegment(game.urlValue)}/Agenda/actions/${action}`;
    }
}

function silent(): HttpContext {
    return new HttpContext().set(SILENT_ERRORS, true);
}

function bySoonest(a: { begin: string }, b: { begin: string }): number {
    return Date.parse(a.begin) - Date.parse(b.begin);
}
