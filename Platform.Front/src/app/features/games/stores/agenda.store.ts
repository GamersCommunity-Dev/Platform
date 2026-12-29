import { computed, inject, Injectable, resource } from "@angular/core";
import { ResourceUtils } from "@shared/utils/resource.utils";
import { firstValueFrom, Observable, tap } from "rxjs";
import { AgendaRequest } from "../models/agenda-request.model";
import { EMPTY_AGENDA } from "../models/agenda.model";
import { GameAgendaService } from "../services/game-agenda.service";
import { GameSheetsStore } from "./game-sheets.store";

/** Provided by the page that shows it, so that each visit reads it again. */
@Injectable()
export class AgendaStore {
    public readonly loading = computed(() => ResourceUtils.isPending(this.agenda));
    public readonly outings = computed(() => this.agenda.value().outings);
    public readonly requests = computed(() => this.agenda.value().requests);
    public readonly unavailableGames = computed(() => this.agenda.value().unavailableGames);

    private readonly gameSheets = inject(GameSheetsStore);
    private readonly service = inject(GameAgendaService);

    private readonly agenda = resource({
        params: () =>
            this.gameSheets.loading() ? undefined : this.gameSheets.sheets.value().map((sheet) => sheet.game),
        loader: ({ params }) => firstValueFrom(this.service.list(params)),
        defaultValue: EMPTY_AGENDA,
    });

    /** Accepting a request may close others and adds an outing: the whole agenda is read again, even after a refusal. */
    public answer(request: AgendaRequest, accept: boolean): Observable<unknown> {
        return this.service
            .answer(request.game, request.publicId, accept)
            .pipe(tap({ next: () => this.agenda.reload(), error: () => this.agenda.reload() }));
    }
}
