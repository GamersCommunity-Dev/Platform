import { AgendaOuting } from "./agenda-outing.model";
import { AgendaRequest } from "./agenda-request.model";

/** Outings and requests of a player, soonest first, all games together. */
export interface Agenda {
    outings: AgendaOuting[];
    requests: AgendaRequest[];
    /** Titles of the games that did not answer. */
    unavailableGames: string[];
}

export const EMPTY_AGENDA: Agenda = { outings: [], requests: [], unavailableGames: [] };
