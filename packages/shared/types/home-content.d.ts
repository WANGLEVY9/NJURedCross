export interface ArticleCoverCrop {
  x: number;
  y: number;
  width: number;
  height: number;
  sourceWidth: number;
}

export interface HomeSlide {
  image: string;
  title: string;
  link: string;
  crop: ArticleCoverCrop;
}

export interface HomeVolunteer {
  image: string;
  title: string;
}

export interface HomeFootprint {
  /** Display string, may be a range or a bare month (`2025.05.08–09`, `2026.07`). */
  date: string;
  /** Explicit ISO day for ranges; otherwise `date.replaceAll('.', '-')` is used. */
  dateTime?: string;
  dateLabel: string;
  title: string;
  detail: string;
  link: string;
}

export interface HomeContent {
  slides: HomeSlide[];
  volunteers: HomeVolunteer[];
  footprints: HomeFootprint[];
}

export declare const HOME_CONTENT: HomeContent;