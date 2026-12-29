import { LocalizedTextDto } from "./localized-text.dto";

export interface GameRequestDto {
    publicId: string;
    title: LocalizedTextDto;
    details?: LocalizedTextDto;
    begin: string;
    end: string;
    path: string;
    pathLabel: LocalizedTextDto;
}
