import { LocalizedTextDto } from "./localized-text.dto";

export interface GameOutingDto {
    publicId: string;
    title: LocalizedTextDto;
    details?: LocalizedTextDto;
    begin: string;
    end: string;
    status: LocalizedTextDto;
    confirmed: boolean;
    path: string;
}
