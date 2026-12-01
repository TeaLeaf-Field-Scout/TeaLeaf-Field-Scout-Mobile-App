import type { FeatureRecord } from '../layoutC/types';

/**
 * TEST-ONLY: converts a decoded record (flat Int32Array geometry) into the nested "reference shape" that the
 * synthetic vectors' `expectedDecoded` uses (rings of [x, y] pairs). The conversion is lossless. The key order is the
 * one of the vectors' JSON, so a canonical JSON string (and its SHA-256) can be compared.
 */
export interface ReferenceRecord {
  id: string;
  cls: number;
  sub: string;
  generic: boolean;
  tea: boolean;
  clipped: boolean;
  weak: boolean;
  idmask: number | null;
  name: string;
  wd: string;
  si: string;
  ta: string;
  en: string;
  bbox: number[];
  gt: number;
  rings: number[][][];
}

export function toReferenceShape(record: FeatureRecord): ReferenceRecord {
  const { coords, ringOffsets } = record.geometry;
  const rings: number[][][] = [];
  for (let ring = 0; ring + 1 < ringOffsets.length; ring += 1) {
    const vertices: number[][] = [];
    for (let v = ringOffsets[ring]; v < ringOffsets[ring + 1]; v += 1) {
      vertices.push([coords[v * 2], coords[v * 2 + 1]]);
    }
    rings.push(vertices);
  }
  return {
    id: record.id,
    cls: record.classIndex,
    sub: record.sub,
    generic: record.generic,
    tea: record.tea,
    clipped: record.clipped,
    weak: record.weak,
    idmask: record.idMask,
    name: record.name,
    wd: record.wikidata,
    si: record.nameSi,
    ta: record.nameTa,
    en: record.nameEn,
    bbox: [record.bbox[0], record.bbox[1], record.bbox[2], record.bbox[3]],
    gt: record.geometry.type,
    rings,
  };
}

export function canonicalJson(records: readonly FeatureRecord[]): string {
  return JSON.stringify(records.map(toReferenceShape));
}
