import { Component, computed, inject, signal } from "@angular/core";
import { UsersStore } from "@features/users/stores/users.store";
import { NbButtonModule, NbCardModule, NbDialogRef, NbSpinnerModule } from "@nebular/theme";
import { finalize } from "rxjs";

/** Picks another avatar. It closes once the choice is saved. */
@Component({
    standalone: true,
    selector: "app-avatar-dialog",
    imports: [NbCardModule, NbButtonModule, NbSpinnerModule],
    templateUrl: "./avatar-dialog.component.html",
    styleUrl: "./avatar-dialog.component.scss",
})
export class AvatarDialogComponent {
    public readonly usersStore = inject(UsersStore);
    public readonly avatarIds = this.usersStore.listAvatarIds();
    public readonly currentId =
        this.avatarIds.find((id) => this.usersStore.avatarUrlForId(id) === this.usersStore.user()?.avatarUrl) ?? null;
    public readonly selectedId = signal(this.currentId);
    public readonly saving = signal(false);
    public readonly unchanged = computed(() => this.selectedId() === this.currentId);

    private readonly dialogRef = inject(NbDialogRef<AvatarDialogComponent>);

    public save(): void {
        const avatarId = this.selectedId();
        if (avatarId === null || this.unchanged() || this.saving()) {
            return;
        }

        this.saving.set(true);
        this.usersStore
            .updateUser({ avatarId })
            .pipe(finalize(() => this.saving.set(false)))
            .subscribe(() => this.close());
    }

    public close(): void {
        this.dialogRef.close();
    }
}
