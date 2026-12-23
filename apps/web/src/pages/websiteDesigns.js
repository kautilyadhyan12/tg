// The designs of a business's website that move (ROADMAP Stage 2 item 29, Q13; spec Part 3 §16.11), by look (`MOVING_LOOKS`): its
// pictures for a kind of business, its first screen, its band after the memberships, its last picture, and, where it has one, what
// runs between one part and the next (`Between`) and what its styles are told of its pictures (`rootStyle`).
import { comicPanels, dotPictures, paperPieces, pullSteps, xrayRoom } from './websiteArt';
import { ComicBand, ComicClose, ComicFirst } from './websiteComic';
import { CutoutsBand, CutoutsClose, CutoutsFirst } from './websiteCutouts';
import { LiquidBand, LiquidBetween, LiquidClose, LiquidFirst } from './websiteLiquid';
import { PullBand, PullClose, PullFirst } from './websitePull';
import { XrayBand, XrayClose, XrayFirst } from './websiteXray';

/** The cut-outs stuck to Paper cutouts' headings. */
const stickers = ({ cuts }) => Object.fromEntries(cuts.map((src, i) => [`--cut${i + 1}`, `url("${src}")`]));

export const DESIGNS = {
  comic: { art: comicPanels, First: ComicFirst, Band: ComicBand, Close: ComicClose, Between: null },
  xray: { art: xrayRoom, First: XrayFirst, Band: XrayBand, Close: XrayClose, Between: null },
  cutouts: { art: paperPieces, First: CutoutsFirst, Band: CutoutsBand, Close: CutoutsClose, Between: null, rootStyle: stickers },
  liquid: { art: dotPictures, First: LiquidFirst, Band: LiquidBand, Close: LiquidClose, Between: LiquidBetween },
  pull: { art: pullSteps, First: PullFirst, Band: PullBand, Close: PullClose, Between: null },
};
