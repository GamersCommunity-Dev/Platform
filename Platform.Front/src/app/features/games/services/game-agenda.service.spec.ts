import { provideHttpClient, withInterceptors } from "@angular/common/http";
import { HttpTestingController, provideHttpClientTesting } from "@angular/common/http/testing";
import { LOCALE_ID } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { errorInterceptor } from "@core/interceptors/error.interceptor";
import { NbToastrService } from "@nebular/theme";
import { environment } from "environments/environment";
import { GameAgendaDto } from "../dto/game-agenda.dto";
import { Agenda } from "../models/agenda.model";
import { Game } from "../models/game.model";
import { GameAgendaService } from "./game-agenda.service";

const game = (title: string, urlValue: string): Game => ({ title, urlValue }) as Game;
const CHESS = game("Chess Arena", "/chess-arena");
const GO = game("Go", "/go");

const outing = (publicId: string, begin: string): GameAgendaDto["outings"][number] => ({
    publicId,
    title: { en: `Outing ${publicId}`, fr: `Sortie ${publicId}` },
    begin,
    end: begin,
    status: { en: "Signed up" },
    confirmed: true,
    path: `/events/${publicId}`,
});

describe("GameAgendaService", () => {
    let service: GameAgendaService;
    let http: HttpTestingController;
    let toastr: jasmine.SpyObj<NbToastrService>;
    let agenda: Agenda | undefined;

    beforeEach(() => {
        toastr = jasmine.createSpyObj<NbToastrService>("NbToastrService", ["warning", "danger"]);
        TestBed.configureTestingModule({
            providers: [
                provideHttpClient(withInterceptors([errorInterceptor])),
                provideHttpClientTesting(),
                { provide: NbToastrService, useValue: toastr },
                { provide: LOCALE_ID, useValue: "fr-FR" },
            ],
        });
        service = TestBed.inject(GameAgendaService);
        http = TestBed.inject(HttpTestingController);
        agenda = undefined;
    });

    const list = (...games: Game[]): void => void service.list(games).subscribe((value) => (agenda = value));
    const call = (id: string): ReturnType<HttpTestingController["expectOne"]> =>
        http.expectOne(`${environment.apiUrl}/${id}/Agenda/actions/ListMine`);

    it("puts the outings of every game together, soonest first, in the language of the reader", () => {
        list(CHESS, GO);
        call("chessarena").flush({ outings: [outing("b", "2027-01-03T20:00:00Z")], requests: [] });
        call("go").flush({ outings: [outing("a", "2027-01-02T20:00:00Z")], requests: [] });

        expect(agenda?.outings.map((o) => [o.title, o.link, o.status])).toEqual([
            ["Sortie a", "/go/events/a", "Signed up"],
            ["Sortie b", "/chess-arena/events/b", "Signed up"],
        ]);
    });

    it("keeps the others when a game does not answer, and names it without a toast", () => {
        list(CHESS, GO);
        call("chessarena").flush(null, { status: 503, statusText: "Unavailable" });
        call("go").flush({ outings: [outing("a", "2027-01-02T20:00:00Z")], requests: [] });

        expect(agenda?.outings.length).toBe(1);
        expect(agenda?.unavailableGames).toEqual(["Chess Arena"]);
        expect(toastr.danger).not.toHaveBeenCalled();
    });

    it("says nothing of a game that has no agenda", () => {
        list(GO);
        call("go").flush(null, { status: 404, statusText: "Not Found" });

        expect(agenda).toEqual({ outings: [], requests: [], unavailableGames: [] });
        expect(toastr.warning).not.toHaveBeenCalled();
    });

    it("asks nobody when the player has no game", () => {
        list();

        expect(agenda?.outings).toEqual([]);
        http.verify();
    });
});
