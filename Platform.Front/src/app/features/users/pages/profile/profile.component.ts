import { Component, inject } from "@angular/core";
import { Game } from "@features/games/models/game.model";
import { AgendaStore } from "@features/games/stores/agenda.store";
import { GameSheetsStore } from "@features/games/stores/game-sheets.store";
import { toGameRootPath } from "@features/games/utils/game-url.util";
import { AccountSectionComponent } from "@features/users/components/account-section/account-section.component";
import { AvatarDialogComponent } from "@features/users/components/avatar-dialog/avatar-dialog.component";
import { EventRequestsComponent } from "@features/users/components/event-requests/event-requests.component";
import { NextOutingsComponent } from "@features/users/components/next-outings/next-outings.component";
import { UsersStore } from "@features/users/stores/users.store";
import { ShareButtonComponent, SkeletonComponent } from "@gamerscommunity-dev/gc-ui";
import { NbCardModule, NbDialogService, NbIconModule } from "@nebular/theme";
import { GameTileComponent } from "@shared/components/game-tile/game-tile.component";
import { UserHandleComponent } from "@shared/components/user-handle/user-handle.component";

@Component({
    standalone: true,
    selector: "app-profile",
    imports: [
        NbCardModule,
        NbIconModule,
        GameTileComponent,
        ShareButtonComponent,
        SkeletonComponent,
        UserHandleComponent,
        AccountSectionComponent,
        EventRequestsComponent,
        NextOutingsComponent,
    ],
    providers: [AgendaStore],
    templateUrl: "./profile.component.html",
    styleUrl: "./profile.component.scss",
})
export class ProfileComponent {
    public readonly usersStore = inject(UsersStore);
    public readonly gameSheets = inject(GameSheetsStore);

    private readonly dialogs = inject(NbDialogService);

    public playersLink(game: Game): string {
        return `${toGameRootPath(game.urlValue)}/players`;
    }

    public changeAvatar(): void {
        this.dialogs.open(AvatarDialogComponent);
    }
}
