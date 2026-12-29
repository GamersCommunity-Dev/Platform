import { ConversationMemberDto } from "./conversation-member.dto";

export interface ConversationDto {
    publicId: string;
    kind: "dm" | "group" | "guild" | "team" | string;
    title?: string | null;
    displayTitle: string;
    pictureUrl?: string | null;
    idOwner?: number | null;
    isOwner: boolean;
    membershipLocked?: boolean;
    /** Shell path of the guild or team page, absent when its game is not on the site. */
    pagePath?: string | null;
    creationDate: string;
    lastMessage?: string | null;
    lastDate?: string | null;
    unreadCount?: number;
    peerId?: number | null;
    peerPublicId?: string | null;
    peerNickname?: string | null;
    peerDiscriminator?: string | null;
    peerAvatarUrl?: string | null;
    members?: ConversationMemberDto[];
}
