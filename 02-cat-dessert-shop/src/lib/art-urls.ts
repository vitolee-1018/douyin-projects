/**
 * 落地页水彩原画素材 CDN 地址（由平台上传返回，严格不带时效参数）。
 * 图片未就绪或为空时，bakery-painter.ts 自动呈现完整程序绘本矢量兜底。
 */
export const LANDING_ART_URLS = {
  bgOld: '',
  bgNew: '',
  sprites: '',
  cats: '',
  locks: '',
} as const;

export type ArtAssetKey = keyof typeof LANDING_ART_URLS;
