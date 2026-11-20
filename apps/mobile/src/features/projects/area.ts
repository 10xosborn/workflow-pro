import type { TFunction } from 'i18next';

import type { PlaceOption } from './project-form';

/**
 * A project's town or area as the project screens show it. Its GeoNames district, when the place
 * has one, tells apart the many towns that share a name within a region.
 */
export type Area = { place: string; region: string; district: string | null };

export const areaOf = (place: Pick<PlaceOption, 'name' | 'region' | 'district'>): Area => ({
  place: place.name,
  region: place.region,
  district: place.district,
});

/** "Kasoa, Awutu Senya East, Central", or "Kasoa, Central" for a place without a district. */
export function areaLine(t: TFunction, area: Area): string {
  return area.district
    ? t('project.form.areaWithDistrict', { place: area.place, district: area.district, region: area.region })
    : t('project.form.areaChosen', { place: area.place, region: area.region });
}
