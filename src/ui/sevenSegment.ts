// Faithful recreation of the original 2011 tlav.cpp red 7-segment LED score counter
const DIGIT_MAP: Record<string, number[]> = {
  '0': [1, 1, 1, 1, 1, 1, 0],
  '1': [0, 1, 1, 0, 0, 0, 0],
  '2': [1, 1, 0, 1, 1, 0, 1],
  '3': [1, 1, 1, 1, 0, 0, 1],
  '4': [0, 1, 1, 0, 0, 1, 1],
  '5': [1, 0, 1, 1, 0, 1, 1],
  '6': [1, 0, 1, 1, 1, 1, 1],
  '7': [1, 1, 1, 0, 0, 0, 0],
  '8': [1, 1, 1, 1, 1, 1, 1],
  '9': [1, 1, 1, 1, 0, 1, 1],
};

// Beveled hexagonal segments (a, b, c, d, e, f, g) inside a 24x44 viewBox
const SEGMENT_POLYGONS = [
  '4,3 6,1 18,1 20,3 18,5 6,5', // a (top)
  '21,4 23,6 23,19 21,21 19,19 19,6', // b (top-right)
  '21,23 23,25 23,38 21,40 19,38 19,25', // c (bottom-right)
  '4,41 6,39 18,39 20,41 18,43 6,43', // d (bottom)
  '3,23 5,25 5,38 3,40 1,38 1,25', // e (bottom-left)
  '3,4 5,6 5,19 3,21 1,19 1,6', // f (top-left)
  '4,22 6,20 18,20 20,22 18,24 6,24', // g (middle)
];

const SVG_NS = 'http://www.w3.org/2000/svg';

export class SevenSegmentDisplay {
  private digitPolygons: SVGPolygonElement[][] = [];
  private lastValue = -1;
  private digitsCount: number;

  constructor(container: HTMLElement, digitsCount = 8) {
    this.digitsCount = digitsCount;
    container.innerHTML = '';

    for (let i = 0; i < digitsCount; i++) {
      const svg = document.createElementNS(SVG_NS, 'svg');
      svg.setAttribute('viewBox', '0 0 24 44');
      svg.setAttribute('aria-hidden', 'true');
      svg.classList.add('led-digit');

      const polys: SVGPolygonElement[] = [];
      for (const pts of SEGMENT_POLYGONS) {
        const poly = document.createElementNS(SVG_NS, 'polygon');
        poly.setAttribute('points', pts);
        poly.classList.add('led-seg');
        svg.appendChild(poly);
        polys.push(poly);
      }

      container.appendChild(svg);
      this.digitPolygons.push(polys);
    }

    this.setValue(0);
  }

  public setValue(value: number): void {
    const clamped = Math.max(0, Math.floor(value));
    if (clamped === this.lastValue) return;
    this.lastValue = clamped;

    const str = String(clamped).padStart(this.digitsCount, '0').slice(-this.digitsCount);
    for (let i = 0; i < this.digitsCount; i++) {
      const mask = DIGIT_MAP[str[i]] ?? DIGIT_MAP['0'];
      const polys = this.digitPolygons[i];
      for (let s = 0; s < 7; s++) {
        polys[s].classList.toggle('on', mask[s] === 1);
      }
    }
  }
}
