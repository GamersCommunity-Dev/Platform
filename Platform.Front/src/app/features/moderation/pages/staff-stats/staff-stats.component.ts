import { DatePipe, DecimalPipe } from "@angular/common";
import { Component, computed, inject, LOCALE_ID } from "@angular/core";
import { SkeletonComponent } from "@gamerscommunity-dev/gc-ui";
import { NbButtonModule, NbSpinnerModule } from "@nebular/theme";
import { DayBarsComponent, DayValue } from "../../components/day-bars/day-bars.component";
import { ModerationNavComponent } from "../../components/moderation-nav/moderation-nav.component";
import { ServiceCard } from "../../models/service-card.model";
import { StaffGame } from "../../models/staff-game.model";
import { GameStat, gameStatLabel } from "../../models/stats-dashboard.model";
import { StaffGamesStore } from "../../stores/staff-games.store";
import { StatsStore } from "../../stores/stats.store";

/**
 * Cockpit of the whole site for the people who decide: the fleet of microservices with their versions and the switch
 * that closes a game entirely, then the community, each game, moderation and social figures. Admins only.
 */
@Component({
    standalone: true,
    selector: "app-staff-stats",
    imports: [
        DatePipe,
        DecimalPipe,
        NbButtonModule,
        NbSpinnerModule,
        SkeletonComponent,
        DayBarsComponent,
        ModerationNavComponent,
    ],
    templateUrl: "./staff-stats.component.html",
    styleUrl: "./staff-stats.component.scss",
})
export class StaffStatsComponent {
    public readonly tilePlaceholders = [0, 1, 2, 3, 4, 5];
    public readonly store = inject(StatsStore);
    public readonly games = inject(StaffGamesStore);

    public readonly signups = computed<DayValue[]>(
        () => this.store.dashboard()?.days.map((d) => ({ day: d.day, value: d.signups })) ?? [],
    );
    public readonly active = computed<DayValue[]>(
        () => this.store.dashboard()?.days.map((d) => ({ day: d.day, value: d.active })) ?? [],
    );
    /** A game closed on purpose is not a system down. */
    public readonly expected = computed(() => this.store.services().filter((s) => !s.game?.isDisabled));
    public readonly online = computed(() => this.expected().filter((s) => s.online).length);

    public readonly signupsLabel = $localize`:@@moderation.stats.chart.signups:Signups per day`;
    public readonly activeLabel = $localize`:@@moderation.stats.chart.active:Active users per day`;

    private readonly locale = inject(LOCALE_ID);

    public constructor() {
        this.refresh();
    }

    public label(stat: GameStat): string {
        return gameStatLabel(stat, this.locale);
    }

    /** Two letters standing for a service that has no logo. */
    public glyph(service: ServiceCard): string {
        return service.title.slice(0, 2).toUpperCase();
    }

    public refresh(): void {
        void this.games.reload();
        void this.store.reload();
    }

    public async setDisabled(game: StaffGame, isDisabled: boolean): Promise<void> {
        await this.games.setDisabled(game, isDisabled);
        // The figures cover the enabled games only.
        await this.store.reload();
    }
}
