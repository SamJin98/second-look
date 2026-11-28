/* Text the original page did not have: names for controls that were unnamed there, and the crop box's keyboard path
   with what a screen reader hears after each key. */
export const zhExtra = {
  title: '第二眼 · Second Look',
  'a.tabs': '工具',
  'a.crop': '裁剪框',
  'a.notices': '提示',
  'hint.cropKeys': '键盘操作：选中照片后，方向键移动裁剪框，按住 Shift 再按方向键调整大小。',
  'say.crop': '裁剪 {w} × {h} 像素，位置 {x}，{y}',
} as const

export const enExtra: Record<keyof typeof zhExtra, string> = {
  title: 'Second Look',
  'a.tabs': 'Tools',
  'a.crop': 'Crop box',
  'a.notices': 'Notices',
  'hint.cropKeys': 'Keyboard: focus the photo, then arrow keys move the crop box and Shift with an arrow key resizes it.',
  'say.crop': 'Crop {w} by {h} pixels, at {x}, {y}',
}
