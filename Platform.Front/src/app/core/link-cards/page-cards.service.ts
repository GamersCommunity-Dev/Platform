import { Injectable } from "@angular/core";
import { PageCard, PageCardDto } from "@gamerscommunity-dev/gc-ui";
import { BaseService } from "@shared/services/base.service";
import { Observable } from "rxjs";

@Injectable()
export class PageCardsService extends BaseService {
    public constructor() {
        super("/platform/LinkCards");
    }

    /** @param path Path on the site: `/users/{id}`. */
    public getByPath(path: string): Observable<PageCard> {
        return this.post<PageCardDto, PageCard>(PageCard, "actions/Get", { path });
    }
}
