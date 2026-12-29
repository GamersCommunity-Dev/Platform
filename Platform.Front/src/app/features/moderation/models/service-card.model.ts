import { FrontVersions } from "./front-versions.model";
import { ServicePart } from "./service-part.model";
import { StaffGame } from "./staff-game.model";
import { StatsDashboard } from "./stats-dashboard.model";

export type ServiceKind = "gateway" | "platform" | "game";

/** One card of the dashboard's fleet: a microservice, its images and their versions. */
export interface ServiceCard {
    key: string;
    kind: ServiceKind;
    title: string;
    logoUrl: string | null;
    online: boolean;
    parts: ServicePart[];
    /** The images of the service run different versions: a deployment is half done. */
    drift: boolean;
    lastSeenAt: Date | null;
    /** The registered game behind the card, which an administrator can close; null for the other services. */
    game: StaffGame | null;
}

/**
 * The Gateway, the Platform, then every game by title. Nothing here names a game. The dashboard only covers the
 * enabled games: `registered` adds the others, so that a closed game can be opened again.
 * Without `fronts` (still loading) the versions read by the browser are unknown.
 */
export function buildServiceCards(
    dashboard: StatsDashboard,
    fronts: FrontVersions | null,
    registered: StaffGame[],
): ServiceCard[] {
    const measured = new Set(dashboard.games.map((game) => game.id));
    const games = [
        ...dashboard.games.map((game) =>
            card(
                `game-${game.id}`,
                "game",
                game.title,
                game.logoUrl,
                game.available,
                game.lastSeenAt,
                [
                    { kind: "consumer", version: game.version },
                    { kind: "front", version: fronts?.games[game.id] ?? null },
                ],
                registered.find((row) => row.id === game.id),
            ),
        ),
        ...registered
            .filter((row) => !measured.has(row.id))
            .map((row) => card(`game-${row.id}`, "game", row.title, row.logoUrl, false, row.lastSeenAt, [], row)),
    ];

    return [
        card("gateway", "gateway", "Gateway", null, true, null, [{ kind: "api", version: fronts?.gateway ?? null }]),
        card("platform", "platform", "Platform", null, true, null, [
            { kind: "consumer", version: dashboard.platformVersion },
            { kind: "front", version: fronts?.shell ?? null },
        ]),
        ...games.sort((a, b) => a.title.localeCompare(b.title)),
    ];
}

function card(
    key: string,
    kind: ServiceKind,
    title: string,
    logoUrl: string | null,
    online: boolean,
    lastSeenAt: Date | null,
    parts: ServicePart[],
    game: StaffGame | null = null,
): ServiceCard {
    const known = new Set(parts.map((p) => p.version).filter((v): v is string => v !== null));
    return { key, kind, title, logoUrl, online, parts, drift: known.size > 1, lastSeenAt, game };
}
