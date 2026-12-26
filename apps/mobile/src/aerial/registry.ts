import type { ImageSourcePropType } from 'react-native';
import { aerialGeoref, type AerialGeoref } from './project';

/**
 * Image requires live here so unit tests can import the projection without loading images.
 * High Cedars holes 1–18. A missing file stays on the vector map.
 * The plate is the corrected USDA NAIP JPEG. Geometry matches the registered affine.
 */
const ART: Partial<Record<number, { image: ImageSourcePropType; placeholder: ImageSourcePropType }>> = {
  1: {
    image: require('../../assets/aerials/corrected/hole1.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole1.jpg') as ImageSourcePropType,
  },
  2: {
    image: require('../../assets/aerials/corrected/hole2.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole2.jpg') as ImageSourcePropType,
  },
  3: {
    image: require('../../assets/aerials/corrected/hole3.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole3.jpg') as ImageSourcePropType,
  },
  4: {
    image: require('../../assets/aerials/corrected/hole4.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole4.jpg') as ImageSourcePropType,
  },
  5: {
    image: require('../../assets/aerials/corrected/hole5.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole5.jpg') as ImageSourcePropType,
  },
  6: {
    image: require('../../assets/aerials/corrected/hole6.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole6.jpg') as ImageSourcePropType,
  },
  7: {
    image: require('../../assets/aerials/corrected/hole7.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole7.jpg') as ImageSourcePropType,
  },
  8: {
    image: require('../../assets/aerials/corrected/hole8.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole8.jpg') as ImageSourcePropType,
  },
  9: {
    image: require('../../assets/aerials/corrected/hole9.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole9.jpg') as ImageSourcePropType,
  },
  10: {
    image: require('../../assets/aerials/corrected/hole10.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole10.jpg') as ImageSourcePropType,
  },
  11: {
    image: require('../../assets/aerials/corrected/hole11.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole11.jpg') as ImageSourcePropType,
  },
  12: {
    image: require('../../assets/aerials/corrected/hole12.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole12.jpg') as ImageSourcePropType,
  },
  13: {
    image: require('../../assets/aerials/corrected/hole13.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole13.jpg') as ImageSourcePropType,
  },
  14: {
    image: require('../../assets/aerials/corrected/hole14.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole14.jpg') as ImageSourcePropType,
  },
  15: {
    image: require('../../assets/aerials/corrected/hole15.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole15.jpg') as ImageSourcePropType,
  },
  16: {
    image: require('../../assets/aerials/corrected/hole16.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole16.jpg') as ImageSourcePropType,
  },
  17: {
    image: require('../../assets/aerials/corrected/hole17.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole17.jpg') as ImageSourcePropType,
  },
  18: {
    image: require('../../assets/aerials/corrected/hole18.jpg') as ImageSourcePropType,
    placeholder: require('../../assets/aerials/corrected/hole18.jpg') as ImageSourcePropType,
  },
};

/** Course key and the OpenGolfAPI id for Cedars At High Cedars. */
const HIGH_CEDARS_IDS = new Set(['high-cedars-orting', '2d198fce-e499-4e5e-9372-5329346fa54d']);

export interface AerialPlate {
  courseId: string;
  hole: number;
  georef: AerialGeoref;
  image: ImageSourcePropType;
  placeholder: ImageSourcePropType;
}

export function aerialPlate(courseId: string, holeNumber: number): AerialPlate | null {
  if (!HIGH_CEDARS_IDS.has(courseId)) return null;
  const georef = aerialGeoref(holeNumber);
  const art = ART[holeNumber] ?? null;
  if (!georef || !art) return null;
  return { courseId, hole: holeNumber, georef, image: art.image, placeholder: art.placeholder };
}
