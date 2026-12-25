import { preload } from 'react-dom';
import archivo from './assets/fonts/archivo/archivo-latin.woff2?url';
import barlow from './assets/fonts/website/barlow-400-latin.woff2?url';
import barlowCondensed from './assets/fonts/website/barlow-condensed-800-latin.woff2?url';
import jakarta from './assets/fonts/website/plus-jakarta-sans-400-800-latin.woff2?url';
import lora from './assets/fonts/website/lora-400-700-latin.woff2?url';
import manrope from './assets/fonts/website/manrope-400-800-latin.woff2?url';
import patrickHand from './assets/fonts/website/patrick-hand-400-latin.woff2?url';
import inter from './assets/fonts/inter/inter-latin.woff2?url';
import fraunces from './home/fonts/fraunces-600-italic.woff2?url';

/** The lettering the top of the page is written in, by look (`gymPage.css`). Asked for as the page begins to arrive: found only
 *  once the page is laid out, it came while the visitor was already reading, and everything under the headline moved. */
const FONTS = { clean: [jakarta], bold: [barlowCondensed, barlow], photo: [archivo, manrope], calm: [fraunces, lora], comic: [patrickHand, jakarta], xray: [inter], cutouts: [inter], liquid: [inter], pull: [inter], flyover: [inter], gallery: [inter], dots: [inter], showroom: [inter], drive: [inter] };

export default function WebsiteLettering({ look }) {
  for (const font of FONTS[look]) preload(font, { as: 'font', type: 'font/woff2', crossOrigin: 'anonymous' });
  return null;
}
