import { normalize } from "./atlas.mjs";
export type Frame = ReturnType<typeof normalize>;
export type Sheet = {
  name: string;
  url: string;
  width: number;
  height: number;
  frames: Frame[];
  image: HTMLImageElement;
  metadata: Frame[];
};
