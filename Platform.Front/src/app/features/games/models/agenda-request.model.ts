import { AgendaEntry } from "./agenda-entry.model";

export interface AgendaRequest extends AgendaEntry {
    linkLabel: string;
}
