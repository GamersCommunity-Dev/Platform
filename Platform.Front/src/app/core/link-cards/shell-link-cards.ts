import { formatDate } from "@angular/common";
import { inject, LOCALE_ID } from "@angular/core";
import { EventsService } from "@features/events/services/events.service";
import { UsersService } from "@features/users/users.service";
import { GameLinkCards } from "@gamerscommunity-dev/gc-ui";
import { firstValueFrom } from "rxjs";

const PAGE = /^\/(users|events)\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})$/i;

/** Cards of the pages of the shell itself, described the way a game describes its own. */
export const shellLinkCards: GameLinkCards = {
    providers: [UsersService, EventsService],
    match: (path) => {
        const [, page, publicId] = PAGE.exec(path) ?? [];
        switch (page?.toLowerCase()) {
            case "users":
                return { type: $localize`:@@core.links.type.user:Player`, load: () => userCard(publicId) };
            case "events":
                return { type: $localize`:@@core.links.type.event:Event`, load: () => eventCard(publicId) };
            default:
                return null;
        }
    },
};

async function userCard(publicId: string): ReturnType<LoadCard> {
    const user = await firstValueFrom(inject(UsersService).getUser(publicId));
    return {
        title: user.nickname,
        suffix: `#${user.discriminator}`,
        visual: { kind: "image", url: user.avatarUrl, shape: "circle" },
        line: $localize`:@@core.links.userLine:Community profile`,
    };
}

async function eventCard(publicId: string): ReturnType<LoadCard> {
    const locale = inject(LOCALE_ID);
    const event = await firstValueFrom(inject(EventsService).getByPublicId(publicId));
    return {
        title: event.title,
        visual: event.image
            ? { kind: "image", url: event.image, shape: "rounded" }
            : { kind: "date", date: event.beginDate },
        line: formatDate(event.beginDate, "fullDate", locale),
    };
}

type LoadCard = NonNullable<ReturnType<GameLinkCards["match"]>>["load"];
