import type { UnitSystem } from './api';

const KG_TO_LBS = 2.20462262;

export function weightUnit(units: UnitSystem): string {
  return units === 'imperial' ? 'lbs' : 'kg';
}

export function toDisplayWeight(kg: number, units: UnitSystem): number {
  if (units === 'imperial') {
    return Math.round(kg * KG_TO_LBS * 10) / 10;
  }
  return Math.round(kg * 10) / 10;
}

export function fromDisplayWeight(value: number, units: UnitSystem): number {
  if (units === 'imperial') {
    return Math.round((value / KG_TO_LBS) * 10) / 10;
  }
  return Math.round(value * 10) / 10;
}

export function formatWeight(kg: number, units: UnitSystem): string {
  return `${toDisplayWeight(kg, units)} ${weightUnit(units)}`;
}
