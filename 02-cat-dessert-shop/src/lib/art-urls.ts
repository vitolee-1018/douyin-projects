/**
 * 落地页水彩原画素材 CDN 地址（由平台上传返回，严格不带时效参数）。
 * 图片未就绪或为空时，bakery-painter.ts 自动呈现完整程序绘本矢量兜底。
 */
export const LANDING_ART_URLS = {
  bgOld: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/c656a9f57755.jpg',
  bgNew: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/5f48e83412d6.jpg',
  sprites: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/6d74ae3f9d4c.webp',
  cats: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/66557ccb93fc.webp',
  locks: 'https://lf-aihub.douyinpic.com/obj/developer/card_7716493956443343651_ext/6ecd3513f25d.webp',
} as const;

export type ArtAssetKey = keyof typeof LANDING_ART_URLS;
