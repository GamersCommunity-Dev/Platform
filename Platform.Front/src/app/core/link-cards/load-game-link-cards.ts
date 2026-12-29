import { loadRemoteModule } from "@angular-architects/native-federation-v4";
import { InjectionToken } from "@angular/core";
import { GameFrontDto } from "@features/games/dto/game-front.dto";
import { toLocalizedFrontUrl } from "@features/games/utils/game-front-url.util";
import { GameLinkCards } from "@gamerscommunity-dev/gc-ui";

/** Every game may expose this module; one that does not gets a card with its name. */
const MODULE = "./LinkCards";

/** Reads how a game describes its pages, without opening the game. Null when it does not. */
export const LOAD_GAME_LINK_CARDS = new InjectionToken<(front: GameFrontDto) => Promise<GameLinkCards | null>>(
    "LOAD_GAME_LINK_CARDS",
    { factory: (): typeof loadGameLinkCards => loadGameLinkCards },
);

async function loadGameLinkCards(front: GameFrontDto): Promise<GameLinkCards | null> {
    try {
        const remote = (await loadRemoteModule({
            remoteName: front.remote,
            remoteEntry: `${toLocalizedFrontUrl(front.url)}/remoteEntry.json`,
            exposedModule: MODULE,
        })) as { linkCards?: GameLinkCards };
        return remote.linkCards ?? null;
    } catch (error) {
        console.warn(`[federation] "${front.remote}" has no link cards`, error);
        return null;
    }
}
