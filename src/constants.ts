export const BOARD_WIDTH = 521;
export const BOARD_HEIGHT = 577;
export const SQUARE_SIZE = 57;

export const BOARD_OFFSET_X = (BOARD_WIDTH - SQUARE_SIZE * 9) / 2;
export const BOARD_OFFSET_Y = (BOARD_HEIGHT - SQUARE_SIZE * 10) / 2;

export const PIECE_IMAGE_MAP: Record<number, string> = {
  0: "/images/oo.gif",
  8: "/images/rk.gif",
  9: "/images/ra.gif",
  10: "/images/rb.gif",
  11: "/images/rn.gif",
  12: "/images/rr.gif",
  13: "/images/rc.gif",
  14: "/images/rp.gif",
  16: "/images/bk.gif",
  17: "/images/ba.gif",
  18: "/images/bb.gif",
  19: "/images/bn.gif",
  20: "/images/br.gif",
  21: "/images/bc.gif",
  22: "/images/bp.gif",
};
