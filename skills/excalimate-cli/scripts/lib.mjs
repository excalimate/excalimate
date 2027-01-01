export const TONES = {
  blue: { stroke: '#74c0fc', fill: '#15324a' },
  purple: { stroke: '#b197fc', fill: '#2b2245' },
  green: { stroke: '#8ce99a', fill: '#173a24' },
  yellow: { stroke: '#ffd43b', fill: '#3d3311' },
  orange: { stroke: '#ffa94d', fill: '#42280f' },
  pink: { stroke: '#f783ac', fill: '#43182c' },
  gray: { stroke: '#868e96', fill: '#1c1f23' },
};

export const INK = '#f1f3f5';
export const MUTED = '#adb5bd';

const CHAR_WIDTH = 0.85;
const LINE_HEIGHT = 1.25;

const base = (id, type, x, y, width, height, extra = {}) => ({
  id,
  type,
  x,
  y,
  width,
  height,
  strokeColor: INK,
  ...extra,
});

export function text(id, content, cx, top, { size = 20, color = INK, align = 'center' } = {}) {
  const lines = content.split('\n');
  const width = Math.max(...lines.map((line) => line.length)) * size * CHAR_WIDTH;
  const height = lines.length * size * LINE_HEIGHT;
  const x = align === 'center' ? cx - width / 2 : cx;
  return base(id, 'text', x, top, width, height, {
    text: content,
    fontSize: size,
    textAlign: align,
    strokeColor: color,
  });
}

export function backdrop(width, height, color = '#121212') {
  return base('backdrop', 'rectangle', -60, -60, width + 120, height + 120, {
    strokeColor: 'transparent',
    backgroundColor: color,
    roughness: 0,
    strokeWidth: 1,
    locked: true,
  });
}

export function node(
  id,
  { x, y, w, h, title, detail, tone = TONES.blue, dashed = false, titleSize = 30, detailSize = 20 },
) {
  const box = base(id, 'rectangle', x, y, w, h, {
    strokeColor: tone.stroke,
    backgroundColor: tone.fill,
    strokeStyle: dashed ? 'dashed' : 'solid',
    roundness: { type: 3 },
    boundElements: [],
  });
  const titleHeight = title.split('\n').length * titleSize * LINE_HEIGHT;
  const detailHeight = detail ? detail.split('\n').length * detailSize * LINE_HEIGHT : 0;
  const gap = detail ? 10 : 0;
  const top = y + (h - titleHeight - gap - detailHeight) / 2;
  const labels = [
    text(`${id}-title`, title, x + w / 2, top, { size: titleSize, color: tone.stroke }),
  ];
  if (detail) {
    labels.push(
      text(`${id}-detail`, detail, x + w / 2, top + titleHeight + gap, { size: detailSize }),
    );
  }
  const elements = [box, ...labels];
  return {
    box,
    elements,
    ids: elements.map((element) => element.id),
    x,
    y,
    w,
    h,
    cx: x + w / 2,
    cy: y + h / 2,
  };
}

const anchor = (n, side, gap) =>
  ({
    left: [n.x - gap, n.cy],
    right: [n.x + n.w + gap, n.cy],
    top: [n.cx, n.y - gap],
    bottom: [n.cx, n.y + n.h + gap],
  })[side];

function facingSides(from, to) {
  const dx = to.cx - from.cx;
  const dy = to.cy - from.cy;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? ['right', 'left'] : ['left', 'right'];
  return dy > 0 ? ['bottom', 'top'] : ['top', 'bottom'];
}

export function arrow(
  id,
  from,
  to,
  { via = [], fromSide, toSide, dashed = false, color = MUTED, gap = 10 } = {},
) {
  const [startSide, endSide] = fromSide && toSide ? [fromSide, toSide] : facingSides(from, to);
  const [sx, sy] = anchor(from, startSide, gap);
  const end = anchor(to, endSide, gap);
  const points = [[sx, sy], ...via, end].map(([px, py]) => [px - sx, py - sy]);
  const xs = points.map(([px]) => px);
  const ys = points.map(([, py]) => py);
  from.box.boundElements.push({ id, type: 'arrow' });
  to.box.boundElements.push({ id, type: 'arrow' });
  return base(
    id,
    'arrow',
    sx,
    sy,
    Math.max(...xs) - Math.min(...xs),
    Math.max(...ys) - Math.min(...ys),
    {
      points,
      strokeColor: color,
      strokeStyle: dashed ? 'dashed' : 'solid',
      roundness: via.length ? null : { type: 2 },
      startBinding: { elementId: from.box.id, focus: 0, gap },
      endBinding: { elementId: to.box.id, focus: 0, gap },
    },
  );
}
