import heroScreeningRoomImg from './images/hero-screening-room.jpg';
import watchTogetherLoungeImg from './images/watch-together-lounge.jpg';
import filmStillAlpineImg from './images/film-still-alpine.jpg';
import coverProjectorImg from './images/cover-projector.jpg';
import coverTheaterImg from './images/cover-theater.jpg';
import coverMusicImg from './images/cover-music.jpg';
import cinovaLogoPng from './images/cinova-logo.png';

export const CINEMA_IMAGES = {
  // Primary minimal luxury editorial photography
  heroScreeningRoom: heroScreeningRoomImg,
  watchTogetherLounge: watchTogetherLoungeImg,
  filmStillAlpine: filmStillAlpineImg,
  coverProjector: coverProjectorImg,
  coverTheater: coverTheaterImg,
  coverMusic: coverMusicImg,
  cinovaLogo: cinovaLogoPng,

  // Legacy key aliases mapped to the new luxury imagery so existing imports stay cohesive
  neonTheater: filmStillAlpineImg,
  watchTogetherSplit: watchTogetherLoungeImg,
  cinemaProjector: coverProjectorImg,
  cosmicBokeh: coverTheaterImg,
  electricCinema: heroScreeningRoomImg,
  electricLightning: coverProjectorImg,
};

const FALLBACK_COVERS = [
  coverTheaterImg,
  heroScreeningRoomImg,
  filmStillAlpineImg,
  coverProjectorImg,
  coverMusicImg,
];

export function getRoomCoverFallback(category = '', seed = 0) {
  const cat = String(category || '').toLowerCase();
  if (cat.includes('music')) return coverMusicImg;
  if (cat.includes('movie') || cat.includes('film') || cat.includes('trailer')) return coverTheaterImg;
  if (cat.includes('study') || cat.includes('doc')) return coverProjectorImg;
  if (cat.includes('anime') || cat.includes('comedy') || cat.includes('gaming')) return heroScreeningRoomImg;
  const idx = Math.abs(Number(seed) || 0) % FALLBACK_COVERS.length;
  return FALLBACK_COVERS[idx];
}
