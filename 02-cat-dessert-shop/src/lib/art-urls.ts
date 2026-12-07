/**
 * 落地页水彩原画素材 CDN 地址（由平台上传返回，严格不带时效参数）。
 * 图片未就绪或为空时，bakery-painter.ts 自动呈现完整程序绘本矢量兜底。
 */
export const LANDING_ART_URLS = {
  bgOld: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/c656a9f57755.jpg',
  bgNew: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/5f48e83412d6.jpg',
  sprites: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/e2f6c408be10.webp',
  cats: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/66557ccb93fc.webp',
  locks: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/6ecd3513f25d.webp',
} as const;

export const ORDER_ITEM_ICON_URLS: Record<string, string> = {
  A1: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/9b8a7f869ecf.png',
  A2: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/c0d7460066c3.png',
  A3: 'https://lf-aihub.douyinvod.com/obj/developer/card_7716493956443343651_ext/038b70f917a5.png',
  B1: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/8b4066b646fd.png',
  B2: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/9c9bbcd9e07e.png',
  B3: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/c4ff092e0874.png',
  C1: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/ce0b3c248118.png',
  C2: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/c46d2dd27fc2.png',
  C3: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/c0a310ce2a51.png',
};

export type ArtAssetKey = keyof typeof LANDING_ART_URLS;
