import { inject, LOCALE_ID } from "@angular/core";
import { GameLinkCards, PageCardLook } from "@gamerscommunity-dev/gc-ui";
import { firstValueFrom } from "rxjs";
import { PageCardsService } from "./page-cards.service";

const PAGE = /^\/(users|events)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** Cards of the pages of the shell itself, described the way a game describes its own. */
export const shellLinkCards: GameLinkCards = {
    providers: [PageCardsService],
    match: (path) => {
        switch (PAGE.exec(path)?.[1].toLowerCase()) {
            case "users":
                return { type: $localize`:@@core.links.type.user:Player`, load: () => readCard(path) };
            case "events":
                return {
                    type: $localize`:@@core.links.type.event:Event`,
                    load: () => readCard(path, { shape: "rounded" }),
                };
            default:
                return null;
        }
    },
};

/** Described by the server, which gives the same cards to Discord. */
async function readCard(path: string, look?: PageCardLook): ReturnType<LoadCard> {
    const locale = inject(LOCALE_ID);
    return (await firstValueFrom(inject(PageCardsService).getByPath(path))).toLinkCard(locale, look);
}

type LoadCard = NonNullable<ReturnType<GameLinkCards["match"]>>["load"];
