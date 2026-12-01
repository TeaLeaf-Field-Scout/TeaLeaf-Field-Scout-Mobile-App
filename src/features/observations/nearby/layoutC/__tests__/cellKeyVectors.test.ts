import { cellCoordOf, cellIndexOf, quantize } from '../cellKey';
import { cellKeyDoc } from '../../testing/fixtures';
import type { CellKeyVector } from '../../testing/fixtures';

const vectors = cellKeyDoc.vectors;

describe('the 27 synthetic cell-key vectors', () => {
  test('there are 27 distinct vectors', () => {
    expect(vectors).toHaveLength(27);
    expect(new Set(vectors.map(v => v.id)).size).toBe(27);
  });

  test.each(vectors.map(v => [v.id + ' (' + v.inputDecimal + ')', v] as [string, CellKeyVector]))('%s', (_label, v) => {
    // the recorded decimal, double and product agree
    expect(Number(v.inputDecimal)).toBe(v.inputDouble);
    expect(v.inputDouble * 100000).toBe(v.productDouble);
    // the quantum and the key follow the rule
    expect(quantize(v.inputDouble)).toBe(v.quantizedQuanta);
    expect(cellIndexOf(v.inputDouble)).toBe(v.expectedKey);
    // the same function serves both axes
    const coord = v.axis === 'lon' ? cellCoordOf(v.inputDouble, 0) : cellCoordOf(0, v.inputDouble);
    expect(coord).not.toBeNull();
    if (coord !== null) {
      expect(v.axis === 'lon' ? coord.ix : coord.iy).toBe(v.expectedKey);
    }
    // negative zero is normalised
    expect(Object.is(quantize(v.inputDouble), -0)).toBe(false);
    expect(Object.is(cellIndexOf(v.inputDouble), -0)).toBe(false);
  });

  test('where the recorded alternatives differ, the rule is what differs from Math.round and floor(deg / 0.1)', () => {
    for (const v of vectors) {
      const viaMathRound = Math.floor(Math.round(v.inputDouble * 100000) / 10000);
      const viaFloatDivision = Math.floor(v.inputDouble / 0.1);
      const normalise = (n: number): number => (n === 0 ? 0 : n);
      expect(normalise(viaMathRound) !== v.expectedKey).toBe(v.differsUnder.halfUpMathRound !== undefined);
      if (v.differsUnder.halfUpMathRound !== undefined) {
        expect(normalise(viaMathRound)).toBe(v.differsUnder.halfUpMathRound);
      }
      expect(normalise(viaFloatDivision) !== v.expectedKey).toBe(v.differsUnder.floatDivision !== undefined);
      if (v.differsUnder.floatDivision !== undefined) {
        expect(normalise(viaFloatDivision)).toBe(v.differsUnder.floatDivision);
      }
    }
  });

  test('negative exact ties at a grid boundary use the lower cell: K08, K13 and K15', () => {
    const byId = (id: string): CellKeyVector => vectors.find(v => v.id === id) as CellKeyVector;
    expect([byId('K08').expectedKey, byId('K13').expectedKey, byId('K15').expectedKey]).toEqual([-1, -2, -3]);
    expect([byId('K08'), byId('K13'), byId('K15')].every(v => v.exactHalfwayInDouble && v.inputDouble < 0)).toBe(true);
  });

  test('positive exact ties never differ from half-up or half-to-even', () => {
    for (const v of vectors.filter(item => item.exactHalfwayInDouble && item.inputDouble > 0)) {
      expect(v.differsUnder.halfUpMathRound).toBeUndefined();
      expect(v.differsUnder.halfToEven).toBeUndefined();
    }
  });

  test('exact grid boundaries 0.3, 0.6, 0.7 belong to the cell that starts there (3, 6, 7)', () => {
    expect(cellIndexOf(0.3)).toBe(3);
    expect(cellIndexOf(0.6)).toBe(6);
    expect(cellIndexOf(0.7)).toBe(7);
  });
});
