// Opens the production build in a real browser, with the Gateway, its hub and a game answered by the test.
// A dependency that still compiles but no longer boots, signs in, federates or renders fails here.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { extname, join } from "node:path";
import { after, before, test } from "node:test";
import { chromium } from "playwright-core";

const ROOT = join(import.meta.dirname, "../dist/Platform.Front/browser");
const MIME = { ".html": "text/html", ".js": "text/javascript", ".json": "application/json", ".css": "text/css" };
const GATEWAY = "http://localhost:5000";
const GAME = "http://localhost:4300";
// SignalR ends each JSON frame with this character.
const FRAME_END = "\u001e";
const REFUSED = Symbol("refused");
const NOW = new Date().toISOString();

const ME = {
    id: 1,
    publicId: "11111111-1111-1111-1111-111111111111",
    idKeycloak: "aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa",
    nickname: "Frodo",
    discriminator: "0001",
    avatarUrl: "",
    mail: "frodo@example.test",
    lastConnection: NOW,
    siteRoles: ["member"],
    gameRoles: [],
};

const SESSION = { accountId: ME.idKeycloak, accessToken: "access-token", expiresIn: 900 };

const API = {
    // A visitor has no session cookie.
    "POST /api/auth/refresh": null,
    "GET /api/gateway/availability": { items: [{ id: "middleearth", available: true }] },
    "GET /api/platform/games": [
        {
            id: 1,
            title: "Middle-earth",
            urlValue: "/middle-earth",
            logoUrl: `${GAME}/logo.png`,
            idType: 1,
            front: { url: GAME, remote: "middleEarth", module: "./Routes", export: "middleEarthRoutes" },
            navigation: [{ path: "/sheet", label: { en: "My hobbit", fr: "Mon hobbit" } }],
            search: { path: "/search", label: { en: "Search the Shire", fr: "Fouiller la Comté" } },
        },
    ],
    "GET /api/platform/gametypes": [{ id: 1, entitled: "MMORPG" }],
    "GET /api/platform/events": [
        {
            id: 1,
            publicId: "22222222-2222-2222-2222-222222222222",
            title: "Council of Elrond",
            description: "<p>Bring the ring</p>",
            idStatus: 1,
            beginDate: NOW,
            endDate: NOW,
            creationDate: NOW,
            modificationDate: NOW,
        },
    ],
    "GET /api/platform/friends": [],
    "GET /api/platform/conversations": [],
    "GET /api/platform/notifications": [],
    "POST /api/platform/users/actions/Load": ME,
    "POST /api/platform/users/actions/Touch": ME,
};

let server, browser, origin;

before(async () => {
    server = createServer(async (request, response) => {
        const path = decodeURIComponent(new URL(request.url, "http://localhost").pathname);
        const file = extname(path) ? path : `${path.split("/")[1]}/index.html`;
        try {
            const body = await readFile(join(ROOT, file));
            response.writeHead(200, { "Content-Type": MIME[extname(file)] ?? "application/octet-stream" }).end(body);
        } catch {
            response.writeHead(404).end();
        }
    });
    await new Promise((resolve) => server.listen(0, "localhost", resolve));
    origin = `http://localhost:${server.address().port}`;
    browser = await chromium.launch({
        executablePath: process.env.CHROME_BIN,
        // Nothing but this test answers: avatars hosted elsewhere must not decide the result.
        args: ["--no-sandbox", "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost"],
    });
});

after(async () => {
    await browser?.close();
    server?.close();
});

async function open(t, path, { api = { ...API }, signedIn = false } = {}) {
    const page = await browser.newPage();
    page.setDefaultTimeout(20_000);
    t.after(() => page.close());
    page.errors = [];
    page.requests = [];
    if (signedIn) api["POST /api/auth/refresh"] = SESSION;
    page.on("pageerror", (error) => page.errors.push(error.message));
    page.on("console", (message) => {
        if (message.type() === "error" && !message.text().startsWith("Failed to load resource")) {
            page.errors.push(message.text());
        }
    });
    page.on("response", (response) => {
        if (response.url().startsWith(origin) && response.status() >= 400) {
            page.errors.push(`${response.status()} ${response.url()}`);
        }
    });

    await page.route(`${GATEWAY}/**`, async (route) => {
        const request = route.request();
        const headers = {
            "Access-Control-Allow-Origin": origin,
            "Access-Control-Allow-Credentials": "true",
            "Access-Control-Allow-Headers": "authorization,content-type,x-requested-with,x-signalr-user-agent",
        };
        if (request.method() === "OPTIONS") return route.fulfill({ status: 204, headers });

        const key = `${request.method()} ${new URL(request.url()).pathname}`;
        const body = request.postData()?.startsWith("{") ? request.postDataJSON() : null;
        page.requests.push({ key, authorization: await request.headerValue("authorization"), body });
        if (key === "POST /hubs/messenger/negotiate") {
            const transports = [{ transport: "WebSockets", transferFormats: ["Text"] }];
            const json = {
                negotiateVersion: 1,
                connectionId: "c",
                connectionToken: "t",
                availableTransports: transports,
            };
            return route.fulfill({ headers, json });
        }
        if (!(key in api)) page.errors.push(`Unexpected call: ${key}`);
        const answer = (typeof api[key] === "function" ? api[key](body) : api[key]) ?? null;
        return route.fulfill(
            answer?.[REFUSED] ? { headers, status: answer.status, json: answer.json } : { headers, json: answer },
        );
    });
    // Games answer nothing unless the test plays one.
    await page.route(`${GAME}/**`, (route) => route.abort());

    page.start = () => page.goto(`${origin}/${path}`);
    return page;
}

for (const locale of ["en-US", "fr-FR"]) {
    for (const [path, text] of Object.entries({ home: "Middle-earth", events: "Council of Elrond" })) {
        test(`${locale}/${path} renders for a visitor`, async (t) => {
            const page = await open(t, `${locale}/${path}`);
            await page.start();

            await page.getByText(text).filter({ visible: true }).first().waitFor();

            assert.deepEqual(page.errors, []);
        });
    }
}

test("A stored session signs the player in and follows the realtime hub", async (t) => {
    const api = { ...API };
    const page = await open(t, "en-US/social/friends", { api, signedIn: true });
    let hub;
    const connected = new Promise((resolve) => {
        void page.routeWebSocket(/hubs\/messenger/, (socket) => {
            hub = socket;
            socket.onMessage((frame) => {
                if (!String(frame).includes('"protocol"')) return;
                socket.send(`{}${FRAME_END}`);
                resolve();
            });
        });
    });
    await page.start();

    await page.getByText("Frodo").first().waitFor();
    await connected;
    const load = page.requests.find((request) => request.key.endsWith("/Load"));
    assert.equal(load.authorization, `Bearer ${SESSION.accessToken}`);

    api["GET /api/platform/friends"] = [
        {
            id: 7,
            publicId: "33333333-3333-3333-3333-333333333333",
            idFriendAsking: 2,
            idFriendReceive: 1,
            idFriendStatus: 2,
            peerId: 2,
            peerPublicId: "44444444-4444-4444-4444-444444444444",
            peerNickname: "Samwise",
            peerDiscriminator: "0002",
            peerAvatarUrl: "",
        },
    ];
    hub.send(JSON.stringify({ type: 1, target: "friend.updated", arguments: [{}] }) + FRAME_END);

    await page.getByText("Samwise").first().waitFor();
    assert.deepEqual(page.errors, []);
});

test("The bell lists a game's notification and opens the notification settings", async (t) => {
    const api = {
        ...API,
        "GET /api/platform/notifications": [
            {
                id: 5,
                publicId: "55555555-5555-5555-5555-555555555555",
                idUser: 1,
                idGame: 1,
                kind: "fellowship_invite",
                title: "Join the Fellowship",
                body: "Gandalf invites you.",
                linkUrl: "/middle-earth/fellowships/1",
                isRead: false,
                payloadJson: JSON.stringify({
                    game: "middle-earth",
                    gameTitle: "Middle-earth",
                    title: { en: "Join the Fellowship", fr: "Rejoignez la Communauté" },
                    body: { en: "Gandalf invites you." },
                }),
                creationDate: NOW,
            },
        ],
        "GET /api/platform/notificationpreferences": [
            { isEnabled: true, kinds: [{ key: "friend_request", isEnabled: true, enabledByDefault: true }] },
            {
                idGame: 1,
                urlValue: "/middle-earth",
                title: "Middle-earth",
                logoUrl: `${GAME}/logo.png`,
                isEnabled: true,
                kinds: [
                    {
                        key: "fellowship_invite",
                        label: { en: "Fellowship invitations", fr: "Invitations de la Communauté" },
                        isEnabled: true,
                        enabledByDefault: true,
                    },
                ],
            },
        ],
    };
    const page = await open(t, "fr-FR/home", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    await page.locator(".notification-bell__trigger").click();
    await page.getByText("Rejoignez la Communauté").waitFor();
    await page.locator(".notification-bell__settings").click();
    await page.getByText("Invitations de la Communauté").waitFor();

    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/preferences.png` });
    assert.deepEqual(page.errors, []);
});

test("A visitor signs in with a password, then signs out", async (t) => {
    const api = {
        ...API,
        "POST /api/auth/login": SESSION,
        "POST /api/auth/logout": null,
        "POST /api/middleearth/Players/actions/Resolve": null,
    };
    const page = await open(t, "en-US/users/login", { api });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    await page.getByLabel("Email").fill(ME.mail);
    await page.getByLabel("Password").fill("my-precious");
    await page.getByRole("button", { name: "Log in" }).click();

    await page.waitForURL((url) => url.pathname.endsWith("/home"));
    await page.locator("app-header app-avatar").click();
    await page.waitForURL((url) => url.pathname.endsWith("/users/profile"));

    // The menu under the avatar still opens on hover.
    await page.mouse.move(0, 400);
    await page.locator("app-header app-avatar").hover();
    await page.getByRole("link", { name: "Logout" }).click();
    await page.getByText("Frodo").first().waitFor({ state: "detached" });
    assert.deepEqual(page.errors, []);
});

test("A player downloads their data, then deletes their account", async (t) => {
    const conversation = {
        publicId: "66666666-6666-6666-6666-666666666666",
        kind: "dm",
        displayTitle: "",
        isOwner: false,
        creationDate: NOW,
        lastMessage: "Farewell",
        lastDate: NOW,
        peerId: 9,
        peerPublicId: "77777777-7777-7777-7777-777777777777",
        peerNickname: "",
        peerDiscriminator: "",
        peerAvatarUrl: "",
    };
    const api = {
        ...API,
        "GET /api/platform/conversations": [conversation],
        [`GET /api/platform/conversations/${conversation.publicId}`]: conversation,
        "POST /api/middleearth/Players/actions/Resolve": null,
        "POST /api/platform/messages/actions/ListThread": [
            {
                publicId: "88888888-8888-8888-8888-888888888888",
                conversationPublicId: "66666666-6666-6666-6666-666666666666",
                content: "Farewell",
                idSender: 9,
                senderPublicId: "77777777-7777-7777-7777-777777777777",
                senderNickname: "",
                creationDate: NOW,
            },
        ],
        "POST /api/platform/messages/actions/MarkRead": true,
        "POST /api/platform/accountdata/actions/GetExport": { site: { nickname: "Frodo" }, unavailableGames: [] },
        "POST /api/platform/accountdata/actions/GetDeletionPreview": {
            hasPassword: true,
            leaderships: [
                { game: "Middle-earth", group: "Fellowship", successor: "Aragorn" },
                { game: "Middle-earth", group: "Bag End", successor: null },
            ],
            unavailableGames: [],
        },
        "POST /api/auth/delete": null,
    };
    const page = await open(t, "fr-FR/users/profile", { api, signedIn: true });
    const shot = async (name) => {
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
    };
    await page.routeWebSocket(/hubs\/messenger/, (socket) =>
        socket.onMessage((frame) => String(frame).includes('"protocol"') && socket.send(`{}${FRAME_END}`)),
    );
    await page.start();

    const downloading = page.waitForEvent("download");
    await page.getByRole("button", { name: "Télécharger" }).click();
    const file = await downloading;
    assert.match(file.suggestedFilename(), /^gamers-community-.*\.json$/);
    assert.equal(JSON.parse(await readFile(await file.path(), "utf8")).site.nickname, "Frodo");
    await page.getByText("Données téléchargées").waitFor();
    await shot("profile");

    // What the others see of a deleted account.
    await page.locator(".messenger-dock__fab").click();
    await page.getByRole("button", { name: /Compte supprimé/ }).click();
    await page.getByText("Vous ne pouvez plus lui écrire.").waitFor();
    assert.equal(await page.locator("nb-chat-form").count(), 0);
    await shot("messenger");
    await page.getByRole("button", { name: "Fermer" }).first().click();

    await page.getByRole("button", { name: "Supprimer…" }).click();
    const dialog = page.locator("app-delete-account-dialog");
    await dialog.getByText("Aragorn").waitFor();
    await shot("dialog");
    await dialog.getByLabel("Votre mot de passe, pour confirmer").fill("my-precious");
    await dialog.getByRole("button", { name: "Supprimer mon compte" }).click();

    await page.getByText("Votre compte est supprimé").waitFor();
    await shot("deleted");
    const deletion = page.requests.find((request) => request.key === "POST /api/auth/delete");
    assert.equal(deletion.authorization, `Bearer ${SESSION.accessToken}`);
    await page.getByText("Frodo").first().waitFor({ state: "detached" });
    assert.deepEqual(page.errors, []);
});

test("The profile gathers the outings and the requests of the games", async (t) => {
    const slot = { begin: "2027-01-01T20:00:00Z", end: "2027-01-01T22:00:00Z" };
    const outing = (publicId, fr, status, confirmed) => ({
        ...slot,
        publicId,
        title: { en: fr, fr },
        details: { en: "with Sam", fr: "avec Sam" },
        status: { en: status, fr: status },
        confirmed,
        path: `/events/${publicId}`,
    });
    const request = (publicId, fr) => ({
        ...slot,
        publicId,
        title: { en: fr, fr },
        details: { en: "Best of three", fr: "Trois manches" },
        path: "/teams/1",
        pathLabel: { en: "See the team", fr: "Voir l'équipe" },
    });
    const agenda = {
        outings: [
            outing("raid", "Marche sur le Mordor", "Inscrit", true),
            outing("feast", "Fête à Cul-de-Sac", "Liste d'attente, place 2", false),
        ],
        requests: [
            request("rohan", "Rohan veut jouer contre Gondor"),
            request("moria", "Moria veut jouer contre Gondor"),
        ],
    };
    const api = {
        ...API,
        "POST /api/middleearth/Players/actions/Resolve": { playerPublicId: "frodo", hasSheet: true },
        "POST /api/middleearth/Agenda/actions/ListMine": agenda,
        "POST /api/middleearth/Agenda/actions/Answer": { publicId: "rohan", accept: true },
        [`PUT /api/platform/users/${ME.publicId}`]: ME,
    };
    const page = await open(t, "fr-FR/users/profile", { api, signedIn: true });
    const shot = async (name) => {
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
    };
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    const outings = page.locator("app-next-outings");
    await outings.getByText("Marche sur le Mordor").waitFor();
    assert.equal(await outings.getByRole("link").first().getAttribute("href"), "/fr-FR/middle-earth/events/raid");
    const requests = page.locator("app-event-requests");
    await requests.getByText("Moria veut jouer contre Gondor").waitFor();
    await shot("profile-cards");
    await page.setViewportSize({ width: 390, height: 844 });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/profile-phone.png` });
    await page.setViewportSize({ width: 1280, height: 720 });

    // The game closes the other request of the slot, and the whole agenda is read again.
    api["POST /api/middleearth/Agenda/actions/ListMine"] = {
        outings: [...agenda.outings, outing("match", "Gondor contre Rohan", "Match confirmé", true)],
        requests: [],
    };
    await requests.getByRole("button", { name: "Accepter" }).first().click();
    await outings.getByText("Gondor contre Rohan").waitFor();
    await page.getByText("Demande acceptée").waitFor();
    assert.equal(await requests.getByRole("button").count(), 0);
    const answer = page.requests.find(({ key }) => key.endsWith("/Agenda/actions/Answer"));
    assert.deepEqual(answer.body, { publicId: "rohan", accept: true });

    await page.getByRole("button", { name: "Changer mon avatar" }).click();
    const dialog = page.locator("app-avatar-dialog");
    const save = dialog.getByRole("button", { name: "Enregistrer l'avatar" });
    // Nothing to save until another avatar is picked.
    await dialog.getByRole("button", { name: "Enregistrer l'avatar", disabled: true }).waitFor();
    await dialog.getByRole("button", { name: "Avatar 5" }).click();
    await dialog.locator('[aria-pressed="true"]').waitFor();
    await shot("avatar-dialog");
    await save.click();
    await dialog.waitFor({ state: "detached" });
    await page.getByText("Vos modifications sont enregistrées.").waitFor();
    assert.equal(page.requests.find(({ key }) => key.startsWith("PUT ")).body.avatarId, 5);
    assert.deepEqual(page.errors, []);
});

test("A page for members sends the visitor away", async (t) => {
    const page = await open(t, "en-US/social/friends");
    await page.start();

    await page.waitForURL((url) => !url.pathname.includes("/social/"));
    assert.ok(!page.requests.some((request) => request.key.includes("friends")));
});

/** Serves the front of the game, with these routes. */
async function playGame(page, routes) {
    const shell = JSON.parse(await readFile(join(ROOT, "fr-FR/remoteEntry.json"), "utf8"));
    const names = ["@angular/core", "@angular/router", "@angular/common/http"];
    const remoteEntry = {
        name: "middleEarth",
        exposes: [{ key: "./Routes", outFileName: "Routes.js" }],
        shared: shell.shared.filter((s) => names.includes(s.packageName)),
    };
    await page.route(`${GAME}/**`, (route) => {
        const headers = { "Access-Control-Allow-Origin": "*" };
        return route.request().url() === `${GAME}/fr-FR/remoteEntry.json`
            ? route.fulfill({ headers, json: remoteEntry })
            : route.fulfill({ headers, contentType: "text/javascript; charset=utf-8", body: routes });
    });
}

test("A game loads in the shell and shares its Angular", async (t) => {
    // Injecting the shell's router only works when both sides run the same Angular instance.
    const routes = `
        import { inject, ɵɵdefineComponent, ɵɵtext } from "@angular/core";
        import { HttpClient } from "@angular/common/http";
        import { Router } from "@angular/router";
        class Game {
            router = inject(Router);
            http = inject(HttpClient);
            constructor() {
                this.http.post("${GATEWAY}/api/middleearth/LfgAds/actions/Create", {}).subscribe();
                this.http.put("${GATEWAY}/api/middleearth/hobbits/1", {}).subscribe();
            }
            static ɵfac = () => new Game();
            static ɵcmp = ɵɵdefineComponent({
                type: Game, selectors: [["game"]], decls: 1, vars: 0,
                template: (mode, game) => { if (mode & 1) ɵɵtext(0, "Shared router at " + game.router.url); },
            });
        }
        export const middleEarthRoutes = [{ path: "", component: Game }];`;
    const api = {
        ...API,
        "POST /api/middleearth/LfgAds/actions/Create": {},
        "PUT /api/middleearth/hobbits/1": {},
    };
    const page = await open(t, "fr-FR/middle-earth", { api });
    await playGame(page, routes);
    await page.start();

    await page.getByText("Shared router at /").waitFor();
    await page.getByRole("link", { name: "Mon hobbit" }).waitFor();
    await page.getByPlaceholder("Fouiller la Comté").waitFor();
    // The change of the game is confirmed by the shell, its chat message is not.
    await page.getByText("Vos modifications sont enregistrées.").waitFor();
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/confirmation.png` });
    assert.equal(await page.locator("nb-toast").count(), 1);
    assert.deepEqual(page.errors, []);
});

test("The name of a guild in Whispers opens its page", async (t) => {
    const conversation = {
        publicId: "66666666-6666-6666-6666-666666666666",
        kind: "guild",
        title: "Fellowship",
        displayTitle: "Fellowship",
        pagePath: "/middle-earth/guilds/99999999-9999-9999-9999-999999999999",
        isOwner: false,
        creationDate: NOW,
    };
    const api = {
        ...API,
        "GET /api/platform/conversations": [conversation],
        [`GET /api/platform/conversations/${conversation.publicId}`]: conversation,
        "POST /api/platform/messages/actions/ListThread": [],
        "POST /api/platform/messages/actions/MarkRead": true,
    };
    const page = await open(t, "fr-FR/home", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await playGame(
        page,
        `
        import { ɵɵdefineComponent, ɵɵtext } from "@angular/core";
        class Guild {
            static ɵfac = () => new Guild();
            static ɵcmp = ɵɵdefineComponent({
                type: Guild, selectors: [["guild"]], decls: 1, vars: 0,
                template: (mode) => { if (mode & 1) ɵɵtext(0, "Page of the guild"); },
            });
        }
        export const middleEarthRoutes = [{ path: "guilds/:publicId", component: Guild }];`,
    );
    await page.start();

    await page.locator(".messenger-dock__fab").click();
    const panel = page.locator(".messenger-dock__panel");
    await panel.getByRole("button", { name: "Fellowship" }).click();
    await panel.getByRole("heading").getByRole("button", { name: "Fellowship" }).hover();
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/whispers-guild.png` });
    await panel.getByRole("heading").getByRole("button", { name: "Fellowship" }).click();

    await page.getByText("Page of the guild").waitFor();
    assert.ok(page.url().endsWith(conversation.pagePath));
    assert.equal(await panel.count(), 0);
    assert.deepEqual(page.errors, []);
});

test("The shell still opens when the front of a game is down", async (t) => {
    const page = await open(t, "en-US/middle-earth");
    await page.start();

    await page.waitForURL((url) => url.pathname.endsWith("/home"));
    await page.getByText("Game unavailable").waitFor();
});

/** Answer of the dashboard, with the figures of these games. */
const dashboard = (games) => ({
    generatedAt: NOW,
    platformVersion: "1.0.0",
    community: {
        users: 9,
        newUsers7Days: 1,
        newUsers30Days: 2,
        activeToday: 3,
        active7Days: 5,
        active30Days: 8,
        retention7Days: { cohort: 2, retained: 1, rate: 50 },
        retention30Days: { cohort: 0, retained: 0 },
    },
    days: [{ day: NOW.slice(0, 10), signups: 1, active: 3 }],
    moderation: { openReports: 0, reports30Days: 0, handled30Days: 0 },
    social: { posts30Days: 0, messages30Days: 0, friendRequests30Days: 0 },
    games,
});

test("An administrator closes a game from the dashboard and it leaves the site", async (t) => {
    const row = {
        id: 1,
        title: "Middle-earth",
        urlValue: "/middle-earth",
        logoUrl: "",
        frontUrl: GAME,
        genre: "MMORPG",
        lastSeenAt: NOW,
        isDisabled: false,
    };
    const admin = { ...ME, siteRoles: ["admin"] };
    const api = {
        ...API,
        "POST /api/platform/users/actions/Load": admin,
        "POST /api/platform/users/actions/Touch": admin,
        "POST /api/platform/reports/actions/Count": { openCount: 0 },
        "POST /api/platform/games/actions/StaffList": [row],
        "PUT /api/platform/games/1": { ...row, isDisabled: true },
        "GET /api/gateway/version": { version: "1.0.0" },
        "POST /api/platform/stats/actions/Dashboard": dashboard([
            { ...row, available: true, version: "1.0.0", stats: [] },
        ]),
    };
    const page = await open(t, "en-US/moderation", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.route("**/version.json", (route) =>
        route.fulfill({ headers: { "Access-Control-Allow-Origin": "*" }, json: { version: "1.0.0" } }),
    );
    await page.start();

    await page.getByRole("button", { name: "Disable" }).waitFor();
    assert.ok(page.url().endsWith("/moderation/stats"));
    const tabs = await page.locator("app-moderation-nav a").allInnerTexts();
    assert.deepEqual(
        tabs.map((tab) => tab.trim().toLowerCase()),
        ["dashboard", "reports", "users"],
    );
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/dashboard.png` });
    api["GET /api/platform/games"] = [];
    api["POST /api/platform/stats/actions/Dashboard"] = dashboard([]);
    await page.getByRole("button", { name: "Disable" }).click();

    await page.getByRole("button", { name: "Enable" }).waitFor();
    await page.getByText("No game is enabled.").waitFor();
    if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/disabled.png` });
    await page.getByText("Your changes have been saved.").waitFor();
    await page.getByRole("link", { name: "Home" }).first().click();
    await page.getByRole("heading", { name: "Games" }).waitFor();
    assert.equal(await page.getByText("Middle-earth").count(), 0);
    assert.deepEqual(page.errors, []);
});

test("A moderator lands on the reports, without the dashboard", async (t) => {
    const moderator = { ...ME, siteRoles: ["moderator"] };
    const api = {
        ...API,
        "POST /api/platform/users/actions/Load": moderator,
        "POST /api/platform/users/actions/Touch": moderator,
        "POST /api/platform/reports/actions/Count": { openCount: 0 },
        "POST /api/platform/reports/actions/List": [],
    };
    const page = await open(t, "en-US/moderation", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    await page.waitForURL((url) => url.pathname.endsWith("/moderation/reports"));
    await page.locator("app-moderation-nav a").first().waitFor();
    assert.equal(await page.locator("app-moderation-nav a").count(), 2);
    assert.deepEqual(page.errors, []);
});

/** A refusal of the Gateway, for the `api` of a page. */
const refused = (status, code) => ({ [REFUSED]: true, status, json: { Code: code } });

test("The legal pages are readable without an account, in both languages", async (t) => {
    for (const [locale, titles] of Object.entries({
        "en-US": ["Legal notice", "Privacy policy", "Terms of use"],
        "fr-FR": ["Mentions légales", "Politique de confidentialité", "Conditions d'utilisation"],
    })) {
        const page = await open(t, `${locale}/legal/notice`);
        await page.start();
        for (const [index, title] of titles.entries()) {
            await page.locator("app-footer a").nth(index).click();
            await page.getByRole("heading", { name: title, level: 1 }).waitFor();
        }
        assert.equal(await page.locator(".legal ol li").count(), 8);
        assert.deepEqual(page.errors, []);
    }
});

test("A visitor reports a content without an account", async (t) => {
    const api = {
        ...API,
        "POST /api/platform/reports/actions/Submit": {
            publicId: "99999999-9999-9999-9999-999999999999",
            creationDate: NOW,
        },
    };
    const page = await open(t, "en-US/legal/report", { api });
    await page.start();
    const send = page.getByRole("button", { name: "Send the report" });

    await send.click();
    await page.getByText("Give the full address of the page.").waitFor();
    assert.equal(page.requests.filter((request) => request.key.endsWith("/Submit")).length, 0);

    await page.getByLabel("Address of the page").fill("https://gc.example.test/en-US/home");
    await page.locator("#report-rule button").click();
    await page.locator("nb-option", { hasText: "Private information" }).click();
    await page.getByLabel("Why is this content illegal?").fill("Shares my phone number");
    await page.getByLabel("Your name").fill("Bilbo");
    await page.getByLabel("Your email").fill("bilbo@example.test");
    await page.getByRole("checkbox").check();
    await send.click();

    await page.getByText("Reference 99999999").waitFor();
    const { body } = page.requests.find((request) => request.key.endsWith("/Submit"));
    assert.equal(body.rule, "privacy");
    assert.equal(body.goodFaith, true);
    assert.deepEqual(page.errors, []);
});

test("Signing up asks for the age and the terms", async (t) => {
    const api = { ...API, "POST /api/auth/register": SESSION };
    const page = await open(t, "en-US/users/login", { api });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();
    await page.getByRole("button", { name: "Sign up" }).click();
    const submit = page.locator("form").getByRole("button", { name: "Sign up" });

    await page.getByLabel("Email").fill(ME.mail);
    await page.getByLabel("Password").fill("my-precious");
    await page.getByLabel("Date of birth").fill(`${new Date().getFullYear() - 10}-01-31`);
    await page.getByRole("checkbox").check();
    await submit.click();
    await page.getByText("You must be at least 15 to create an account.").waitFor();
    assert.equal(page.requests.filter((request) => request.key.endsWith("/register")).length, 0);

    await page.getByLabel("Date of birth").fill("1990-01-31");
    await submit.click();
    await page.waitForURL((url) => url.pathname.endsWith("/home"));
    const { body } = page.requests.find((request) => request.key.endsWith("/register"));
    assert.equal(body.birthDate, "1990-01-31");
    assert.equal(body.termsVersion, 1);
    assert.deepEqual(page.errors, []);
});

test("A player who never accepted the terms answers before going on", async (t) => {
    const pending = { ...ME, termsRequired: true, ageRequired: true };
    const api = {
        ...API,
        "POST /api/platform/users/actions/Load": pending,
        "POST /api/platform/users/actions/Touch": pending,
        "POST /api/platform/users/actions/AcceptTerms": ME,
    };
    const page = await open(t, "en-US/home", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    const gate = page.getByRole("dialog", { name: "The terms of the site have changed" });
    const accept = gate.getByRole("button", { name: "Accept and continue" });
    assert.equal(await accept.isDisabled(), true);
    await gate.getByRole("button", { name: "Refuse" }).click();
    await gate.getByRole("button", { name: "Delete…" }).waitFor();
    await gate.getByLabel("Date of birth").fill("1990-01-31");
    api["POST /api/platform/users/actions/Touch"] = ME;
    await accept.click();
    await gate.waitFor({ state: "detached" });
    const { body } = page.requests.find((request) => request.key.endsWith("/AcceptTerms"));
    assert.deepEqual(body, { termsVersion: 1, birthDate: "1990-01-31" });
    assert.deepEqual(page.errors, []);
});

test("A banned player reads why, and can still take or erase their data", async (t) => {
    const api = {
        ...API,
        "POST /api/auth/login": SESSION,
        "POST /api/auth/logout": null,
        "POST /api/platform/users/actions/Load": refused(400, "BANNED"),
        "POST /api/platform/accountdata/actions/GetBan": {
            nickname: "Frodo",
            discriminator: "0001",
            reason: "Repeated insults after two mutes.",
            rule: "harassment",
            beginDate: NOW,
            endDate: null,
        },
    };
    const page = await open(t, "en-US/users/login", { api });
    await page.start();
    await page.getByLabel("Email").fill(ME.mail);
    await page.getByLabel("Password").fill("my-precious");
    await page.getByRole("button", { name: "Log in" }).click();

    await page.getByRole("heading", { name: "Your account is banned" }).waitFor();
    await page.getByText("Repeated insults after two mutes.").waitFor();
    await page.getByText("Insults, threats or harassment").waitFor();
    await page.getByText("No end date").waitFor();
    await page.getByRole("button", { name: "Download", exact: true }).waitFor();
    await page.getByRole("button", { name: "Delete…" }).waitFor();

    await page.getByRole("button", { name: "Log out" }).click();
    await page.waitForURL((url) => url.pathname.endsWith("/home"));
    assert.ok(page.requests.some((request) => request.key === "POST /api/auth/logout"));
    assert.deepEqual(page.errors, []);
});

test("The bell explains a removal in full", async (t) => {
    const api = {
        ...API,
        "PUT /api/platform/notifications/55555555-5555-5555-5555-555555555555": true,
        "GET /api/platform/notifications": [
            {
                id: 5,
                publicId: "55555555-5555-5555-5555-555555555555",
                idUser: 1,
                kind: "content_removed",
                title: "notifications.contentRemoved.title",
                body: "notifications.contentRemoved.body",
                linkUrl: null,
                isRead: false,
                payloadJson: JSON.stringify({
                    gameTitle: "Middle-earth",
                    excerpt: "Orcs are stupid",
                    rule: "harassment",
                    explanation: "Insults another player.",
                    reported: true,
                }),
                creationDate: NOW,
            },
        ],
    };
    const page = await open(t, "fr-FR/home", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    await page.locator(".notification-bell__trigger").click();
    await page.getByText("Un modérateur a supprimé un de vos contenus").click();
    const dialog = page.locator("app-decision-dialog");
    for (const text of [
        "Orcs are stupid",
        "Insultes, menaces ou harcèlement",
        "Insults another player.",
        "Un signalement",
    ]) {
        await dialog.getByText(text).waitFor();
    }
    await dialog.getByText("contact-gc@bariserv.net").waitFor();
    assert.deepEqual(page.errors, []);
});

test("Staff names the rule of a sanction and answers a visitor", async (t) => {
    const nobody = "00000000-0000-0000-0000-000000000000";
    const report = {
        publicId: "99999999-9999-9999-9999-999999999999",
        reporterPublicId: nobody,
        reporterNickname: "",
        reporterDiscriminator: "",
        targetPublicId: nobody,
        targetNickname: "",
        targetDiscriminator: "",
        targetAvatarUrl: "",
        reason: "Shares my phone number",
        rule: "privacy",
        visitorName: "Bilbo",
        visitorEmail: "bilbo@example.test",
        status: "open",
        linkUrl: "https://gc.example.test/en-US/home",
        creationDate: NOW,
    };
    const player = {
        ...report,
        publicId: "88888888-8888-8888-8888-888888888888",
        targetPublicId: "77777777-7777-7777-7777-777777777777",
        targetNickname: "Gollum",
        targetDiscriminator: "0003",
        rule: "spam",
        reason: "Sells rings everywhere",
        visitorName: null,
        visitorEmail: null,
    };
    const staff = { ...ME, siteRoles: ["admin"] };
    const api = {
        ...API,
        "POST /api/platform/users/actions/Load": staff,
        "POST /api/platform/users/actions/Touch": staff,
        "POST /api/platform/reports/actions/Count": { openCount: 2 },
        "POST /api/platform/reports/actions/List": [report, player],
        [`PUT /api/platform/reports/${player.publicId}`]: { ...player, status: "actioned" },
        [`PUT /api/platform/reports/${report.publicId}`]: { ...report, status: "actioned" },
        "POST /api/platform/banned": {
            publicId: "66666666-6666-6666-6666-666666666666",
            kind: "ban",
            entitled: "Sells rings",
            beginDate: NOW,
            modoPublicId: ME.publicId,
            modoNickname: ME.nickname,
            active: true,
        },
    };
    const page = await open(t, "en-US/moderation/reports", { api, signedIn: true });
    await page.routeWebSocket(/hubs\/messenger/, () => {});
    await page.start();

    await page.locator(".report-card", { hasText: "Gollum" }).getByRole("button", { name: "Ban" }).click();
    const dialog = page.locator("app-sanction-dialog");
    await dialog.locator("#reason").fill("Sells rings");
    assert.equal(await dialog.getByRole("button", { name: "Confirm" }).isDisabled(), true);
    await dialog.locator("#rule button").click();
    await page.locator("nb-option", { hasText: "Spam, scam or advertising" }).click();
    api["POST /api/platform/reports/actions/List"] = [report];
    await dialog.getByRole("button", { name: "Confirm" }).click();
    // The queue reloads after the sanction: the next click must not land on a card about to be replaced.
    await page.locator(".report-card", { hasText: "Gollum" }).waitFor({ state: "detached" });
    const { body } = page.requests.find((request) => request.key === "POST /api/platform/banned");
    assert.equal(body.rule, "spam");

    const visitor = page.locator(".report-card", { hasText: "Bilbo" });
    assert.equal(await visitor.getByRole("button", { name: "Ban" }).count(), 0);
    api["POST /api/platform/reports/actions/List"] = [{ ...report, status: "actioned" }];
    await visitor.getByRole("button", { name: "Content dealt with" }).click();
    const answer = await visitor.getByRole("link", { name: "Send the decision by email" }).getAttribute("href");
    assert.match(answer, /^mailto:bilbo@example\.test\?subject=.*99999999/);
    assert.deepEqual(page.errors, []);
});

test("A link in Whispers becomes a card, and a profile is shared by its link or its image", async (t) => {
    const SAM = "44444444-4444-4444-4444-444444444444";
    const conversation = {
        publicId: "66666666-6666-6666-6666-666666666666",
        kind: "dm",
        displayTitle: "Samwise",
        isOwner: false,
        creationDate: NOW,
        lastMessage: "Look",
        lastDate: NOW,
        peerId: 2,
        peerPublicId: SAM,
        peerNickname: "Samwise",
        peerDiscriminator: "0002",
        peerAvatarUrl: "",
    };
    const message = (publicId, content) => ({
        publicId,
        conversationPublicId: conversation.publicId,
        content,
        idSender: 2,
        senderPublicId: SAM,
        senderNickname: "Samwise",
        creationDate: NOW,
    });
    const serverCards = {
        [`/users/${SAM}`]: { kind: { en: "Player" }, title: "Samwise", suffix: "#0002", facts: [] },
        [`/users/${ME.publicId}`]: { kind: { en: "Player" }, title: "Frodo", suffix: "#0001", facts: [] },
        "/events/22222222-2222-2222-2222-222222222222": {
            kind: { en: "Event" },
            title: "Council of Elrond",
            date: { at: NOW },
            facts: [],
        },
    };
    const api = {
        ...API,
        "GET /api/platform/conversations": [conversation],
        [`GET /api/platform/conversations/${conversation.publicId}`]: conversation,
        [`GET /api/platform/users/${SAM}`]: {
            id: 2,
            publicId: SAM,
            nickname: "Samwise",
            discriminator: "0002",
            avatarUrl: "",
        },
        [`GET /api/platform/users/${ME.publicId}`]: ME,
        "POST /api/platform/LinkCards/actions/Get": ({ path }) => serverCards[path],
        "POST /api/middleearth/Players/actions/Resolve": null,
        "POST /api/platform/messages": 1,
        "POST /api/platform/messages/actions/MarkRead": true,
        "POST /api/platform/messages/actions/ListThread": [
            message("88888888-8888-8888-8888-888888888881", `My page: ${origin}/fr-FR/users/${SAM}`),
            message(
                "88888888-8888-8888-8888-888888888882",
                `${origin}/events/22222222-2222-2222-2222-222222222222 you come?`,
            ),
        ],
    };
    const page = await open(t, `en-US/users/${ME.publicId}`, { api, signedIn: true });
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin });
    const shot = async (name) => {
        if (process.env.SCREENSHOTS) await page.screenshot({ path: `${process.env.SCREENSHOTS}/${name}.png` });
    };
    await page.routeWebSocket(/hubs\/messenger/, (socket) =>
        socket.onMessage((frame) => String(frame).includes('"protocol"') && socket.send(`{}${FRAME_END}`)),
    );
    await page.start();

    await page.getByRole("button", { name: "Share" }).click();
    const panel = page.getByRole("dialog", { name: "Share" });
    await panel.locator("gc-link-card").getByText("Frodo").waitFor();
    await shot("share");
    await panel.getByRole("button", { name: "Copy the image" }).click();
    await panel.getByRole("button", { name: "Image copied" }).waitFor();
    await panel.getByRole("button", { name: "Copy the link" }).click();
    await panel.getByRole("button", { name: "Link copied" }).waitFor();
    // Without the language of the page: each reader gets their own.
    const link = `${origin}/users/${ME.publicId}`;
    assert.equal(await page.evaluate(() => navigator.clipboard.readText()), link);
    await page.keyboard.press("Escape");

    await page.locator(".messenger-dock__fab").click();
    await page.getByRole("button", { name: /Samwise/ }).click();
    const cards = page.locator(".messenger-dock__messages gc-link-card");
    await cards.getByText("Council of Elrond").waitFor();
    const field = page.locator("nb-chat-form input");
    await field.fill(`Mine: ${link}`);
    await page.locator("gc-link-composer gc-link-card").getByText("Frodo").waitFor();
    await shot("whispers");
    await page.getByRole("button", { name: "Send the link without its card" }).click();
    await field.press("Enter");
    await page.locator(".messenger-dock__bubble-text", { hasText: `Mine: ${link}` }).waitFor();
    const sent = page.requests.find((request) => request.key === "POST /api/platform/messages");
    assert.equal(sent.body.content, `Mine: <${link}>`);

    await cards.filter({ hasText: "Samwise" }).getByRole("link").click();
    await page.waitForURL(`${origin}/en-US/users/${SAM}`);
    assert.equal(await page.locator(".messenger-dock__panel").count(), 0);
    assert.deepEqual(page.errors, []);
});
