export type ListingDTO = {
  id: string;
  title: string | null;
  description: string | null;
  provinceName: string | null;
  districtName: string | null;
  wardName: string | null;
  street: string | null;
  houseNumber: string | null;
  addressExtra: string | null;
  priceValue: number | null;
  priceAbsolute: number | null;
  area: number | null;
  front: number | null;
  frontLabel: string | null;
  lengthM: number | null;
  floor: number | null;
  room: number | null;
  toilet: number | null;
  structure: string | null;
  attribute: string[] | null;
  avatar: string | null;
  images: string[] | null;
  surveyed: boolean;
  surveyNote: string | null;
  surveyPhotos: string[] | null;
  surveyList?: {
    userId: string;
    username: string | null;
    fullName: string | null;
    surveyed: boolean;
    note: string | null;
    photos: string[];
    surveyedAt: string | null;
  }[];
  /** Current user's (or viewed member's) posted marker; null = not posted. */
  posted?: { channels: string[]; count: number; lastPostedAt: string } | null;
  /** Admin "mọi người" view: how many members posted this listing. */
  postedBy?: number;
  sourceCreated: number | null;
  sourceModified: number | null;
  sourcePublished: number | null;
};

export type FiltersData = {
  districts: { district: string; wards: string[] }[];
  floors: number[];
};
