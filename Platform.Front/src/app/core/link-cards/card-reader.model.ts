import { EnvironmentInjector } from "@angular/core";
import { GameLinkCards } from "@gamerscommunity-dev/gc-ui";

/** The pages of the shell or of a game, with what is needed to read them. */
export interface CardReader {
    cards: GameLinkCards;
    injector: EnvironmentInjector;
}
