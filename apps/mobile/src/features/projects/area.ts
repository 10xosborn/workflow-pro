import type { TFunction } from 'i18next';

import type { PlaceOption } from './project-form';

/**
 * A project's town or area as the project screens show it. Its GeoNames district, when the place
 * has one, tells apart the many towns that share a name within a region.
 */
export type Area = { place: string; region: string; district: string | null };

type Place = Pick<PlaceOption, 'name' | 'region' | 'district'>;

/**
 * The place's district, unless the district is named like the place itself (Wa in Wa, Ho in Ho):
 * that tells nothing apart, and would only repeat the name.
 */
const districtOf = (place: Place): string | null =>
  place.district && place.district.trim().toLowerCase() !== place.name.trim().toLowerCase() ? place.district : null;

export const areaOf = (place: Place): Area => ({
  place: place.name,
  region: place.region,
  district: districtOf(place),
});

/** "Kasoa, Awutu Senya East, Central", or "Kasoa, Central" for a place without a district. */
export function areaLine(t: TFunction, area: Area): string {
  return area.district
    ? t('project.form.areaWithDistrict', { place: area.place, district: area.district, region: area.region })
    : t('project.form.areaChosen', { place: area.place, region: area.region });
}

/** The line under a search result's name: "Awutu Senya East, Central", or the region alone. */
export function placeContext(t: TFunction, place: Place): string {
  const district = districtOf(place);
  return district ? t('project.form.placeDistrict', { district, region: place.region }) : place.region;
}
