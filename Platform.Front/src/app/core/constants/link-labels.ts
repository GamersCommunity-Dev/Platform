import { LinkLabels } from "@gamerscommunity-dev/gc-ui";

/** Translations of the share button and of the link cards, for the shell and the games. */
export function linkLabels(): LinkLabels {
    return {
        share: $localize`:@@core.links.share:Share`,
        copyLink: $localize`:@@core.links.copyLink:Copy the link`,
        linkCopied: $localize`:@@core.links.linkCopied:Link copied`,
        copyImage: $localize`:@@core.links.copyImage:Copy the image`,
        imageCopied: $localize`:@@core.links.imageCopied:Image copied`,
        imageSaved: $localize`:@@core.links.imageSaved:Image downloaded`,
        copyFailed: $localize`:@@core.links.copyFailed:Your browser refused the copy. Please try again.`,
        removeCard: $localize`:@@core.links.removeCard:Send the link without its card`,
    };
}
