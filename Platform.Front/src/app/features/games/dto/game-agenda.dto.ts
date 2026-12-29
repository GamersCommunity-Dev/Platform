import { GameOutingDto } from "./game-outing.dto";
import { GameRequestDto } from "./game-request.dto";

export interface GameAgendaDto {
    outings: GameOutingDto[];
    requests: GameRequestDto[];
}
