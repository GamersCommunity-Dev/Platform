import { DatePipe } from "@angular/common";
import { HttpErrorResponse } from "@angular/common/http";
import { Component, inject, signal } from "@angular/core";
import { RouterLink } from "@angular/router";
import { ShellToastrService } from "@core/services/shell-toastr.service";
import { AgendaRequest } from "@features/games/models/agenda-request.model";
import { AgendaStore } from "@features/games/stores/agenda.store";
import { NbButtonModule, NbCardModule } from "@nebular/theme";
import { finalize } from "rxjs";

/** Event requests of every game that wait for the player's answer. Nothing is shown when there is none. */
@Component({
    standalone: true,
    selector: "app-event-requests",
    imports: [DatePipe, RouterLink, NbCardModule, NbButtonModule],
    templateUrl: "./event-requests.component.html",
    styleUrl: "./event-requests.component.scss",
})
export class EventRequestsComponent {
    public readonly agenda = inject(AgendaStore);
    public readonly answering = signal(false);

    private readonly toastr = inject(ShellToastrService);

    public answer(request: AgendaRequest, accept: boolean): void {
        if (this.answering()) {
            return;
        }

        this.answering.set(true);
        this.agenda
            .answer(request, accept)
            .pipe(finalize(() => this.answering.set(false)))
            .subscribe({
                next: () => this.confirm(request, accept),
                error: (error: HttpErrorResponse) => this.explain(error),
            });
    }

    private confirm(request: AgendaRequest, accept: boolean): void {
        this.toastr.success(
            request.title,
            accept
                ? $localize`:@@users.requests.acceptedTitle:Request accepted`
                : $localize`:@@users.requests.declinedTitle:Request declined`,
        );
    }

    private explain(error: HttpErrorResponse): void {
        if (error.status >= 400 && error.status < 500) {
            this.toastr.warning(
                $localize`:@@users.requests.closedMsg:The slot is taken, or the request was withdrawn. The list is up to date again.`,
                $localize`:@@users.requests.closedTitle:This request is closed`,
            );
            return;
        }

        this.toastr.danger(
            $localize`:@@users.requests.failedMsg:The game did not answer. Try again in a moment.`,
            $localize`:@@users.requests.failedTitle:Answer not sent`,
        );
    }
}
