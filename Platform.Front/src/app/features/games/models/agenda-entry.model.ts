import { Game } from "./game.model";

/** What an outing and a request have in common. */
export interface AgendaEntry {
    game: Game;
    publicId: string;
    title: string;
    details: string | null;
    begin: string;
    end: string;
    link: string;
}
