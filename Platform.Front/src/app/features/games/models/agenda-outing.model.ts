import { AgendaEntry } from "./agenda-entry.model";

export interface AgendaOuting extends AgendaEntry {
    status: string;
    /** False while something is still pending: a waiting list, an answer. */
    confirmed: boolean;
}
