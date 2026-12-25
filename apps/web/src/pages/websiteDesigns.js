// The designs of a business's website that move (ROADMAP Stage 2 item 29, Q13; spec Part 3 §16.11), by look (`MOVING_LOOKS`): its
// pictures for a kind of business, its first screen, its band after the memberships, its last picture, and, where it has one, what
// its styles are told of its pictures (`rootStyle`), its own mark in place of a facility's tick (`Tick`) and what the three share, round the page
// (`Around`).
import { MapPin } from 'lucide-react';
import { comicPanels, dotPictures, fieldPictures, flyoverPlace, galleryCards, paperPieces, pullSteps, showroomPlace, townPlace, xrayRoom } from './websiteArt';
import { ComicBand, ComicClose, ComicFirst } from './websiteComic';
import { CutoutsBand, CutoutsClose, CutoutsFirst } from './websiteCutouts';
import { DotsBand, DotsClose, DotsFirst } from './websiteDots';
import { DriveAround, DriveBand, DriveClose, DriveFirst } from './websiteDrive';
import { FlyoverBand, FlyoverClose, FlyoverFirst } from './websiteFlyover';
import { GalleryBand, GalleryClose, GalleryFirst } from './websiteGallery';
import { LiquidBand, LiquidClose, LiquidFirst } from './websiteLiquid';
import { PullBand, PullClose, PullFirst } from './websitePull';
import { ShowroomAround, ShowroomBand, ShowroomClose, ShowroomFirst } from './websiteShowroom';
import { XrayBand, XrayClose, XrayFirst } from './websiteXray';

/** The cut-outs stuck to Paper cutouts' headings. */
const stickers = ({ cuts }) => Object.fromEntries(cuts.map((src, i) => [`--cut${i + 1}`, `url("${src}")`]));

export const DESIGNS = {
  comic: { art: comicPanels, First: ComicFirst, Band: ComicBand, Close: ComicClose },
  xray: { art: xrayRoom, First: XrayFirst, Band: XrayBand, Close: XrayClose },
  cutouts: { art: paperPieces, First: CutoutsFirst, Band: CutoutsBand, Close: CutoutsClose, rootStyle: stickers },
  liquid: { art: dotPictures, First: LiquidFirst, Band: LiquidBand, Close: LiquidClose },
  pull: { art: pullSteps, First: PullFirst, Band: PullBand, Close: PullClose },
  // Its facilities are marked as places on a map.
  flyover: { art: flyoverPlace, First: FlyoverFirst, Band: FlyoverBand, Close: FlyoverClose, Tick: MapPin },
  gallery: { art: galleryCards, First: GalleryFirst, Band: GalleryBand, Close: GalleryClose },
  dots: { art: fieldPictures, First: DotsFirst, Band: DotsBand, Close: DotsClose },
  showroom: { art: showroomPlace, First: ShowroomFirst, Band: ShowroomBand, Close: ShowroomClose, Around: ShowroomAround },
  drive: { art: townPlace, First: DriveFirst, Band: DriveBand, Close: DriveClose, Around: DriveAround },
};
