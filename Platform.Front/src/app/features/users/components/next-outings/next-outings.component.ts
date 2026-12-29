import { DatePipe } from "@angular/common";
import { Component, computed, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { AgendaStore } from "@features/games/stores/agenda.store";
import { SkeletonComponent } from "@gamerscommunity-dev/gc-ui";
import { NbButtonModule, NbCardModule } from "@nebular/theme";

const SHOWN_AT_FIRST = 5;

/** What the player will do in their games, soonest first. */
@Component({
    standalone: true,
    selector: "app-next-outings",
    imports: [DatePipe, RouterLink, NbCardModule, NbButtonModule, SkeletonComponent],
    templateUrl: "./next-outings.component.html",
    styleUrl: "./next-outings.component.scss",
})
export class NextOutingsComponent {
    public readonly agenda = inject(AgendaStore);
    public readonly expanded = signal(false);
    public readonly shown = computed(() =>
        this.expanded() ? this.agenda.outings() : this.agenda.outings().slice(0, SHOWN_AT_FIRST),
    );
    public readonly missingGames = computed(() => this.agenda.unavailableGames().join(", "));
}
