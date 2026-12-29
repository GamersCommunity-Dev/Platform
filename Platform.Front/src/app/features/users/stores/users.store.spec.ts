import { signal } from "@angular/core";
import { TestBed } from "@angular/core/testing";
import { provideRouter } from "@angular/router";
import { Session } from "@core/models/session.model";
import { AuthTokenService } from "@core/services/auth-token.service";
import { PermissionsService } from "@core/services/permissions.service";
import { NbDialogService } from "@nebular/theme";
import { Observable, of, Subject } from "rxjs";
import { User } from "../models/user.model";
import { UsersService } from "../users.service";
import { UsersStore } from "./users.store";

describe("UsersStore account, followed by the games", () => {
    const session = signal<Session | null>(null);
    let profile: Subject<User>;
    let store: UsersStore;

    beforeEach(() => {
        session.set(null);
        profile = new Subject<User>();
        TestBed.configureTestingModule({
            providers: [
                provideRouter([]),
                { provide: AuthTokenService, useValue: { session, logout: (): Observable<void> => of(undefined) } },
                { provide: UsersService, useValue: { loadUser: (): Observable<User> => profile } },
                { provide: PermissionsService, useValue: { applyFromSession: (): void => {}, clear: (): void => {} } },
                { provide: NbDialogService, useValue: {} },
            ],
        });
        store = TestBed.inject(UsersStore);
    });

    function signIn(): void {
        session.set({ accountId: "kc-frodo", accessToken: "token", expiresAt: Date.now() + 900_000 });
        TestBed.tick();
    }

    function loadProfile(): void {
        const frodo = { publicId: "frodo", idKeycloak: "kc-frodo", siteRoles: [], gameRoles: [] };
        profile.next(frodo as unknown as User);
        profile.complete();
    }

    it("is unknown until the profile of a restored session is loaded", () => {
        signIn();
        expect(store.account()).toBeUndefined();

        loadProfile();
        expect(store.account()).toBe("frodo");
    });

    it("goes from the visitor to the player, then back after a sign-out", () => {
        TestBed.tick();
        expect(store.account()).toBeNull();

        signIn();
        expect(store.account()).toBeNull();
        loadProfile();
        expect(store.account()).toBe("frodo");

        store.logout();
        expect(store.account()).toBeNull();
    });
});
