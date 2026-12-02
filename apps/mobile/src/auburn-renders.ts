import type { ImageSourcePropType } from 'react-native';

/** Approved hole renders. Compressed for the phone; the picture itself is unchanged. */
const RENDERS: Record<number, ImageSourcePropType> = {
  1: require('../assets/courses/auburn/auburn-1.jpg'),
  2: require('../assets/courses/auburn/auburn-2.jpg'),
  3: require('../assets/courses/auburn/auburn-3.jpg'),
  4: require('../assets/courses/auburn/auburn-4.jpg'),
  5: require('../assets/courses/auburn/auburn-5.jpg'),
  6: require('../assets/courses/auburn/auburn-6.jpg'),
  7: require('../assets/courses/auburn/auburn-7.jpg'),
  8: require('../assets/courses/auburn/auburn-8.jpg'),
  9: require('../assets/courses/auburn/auburn-9.jpg'),
  10: require('../assets/courses/auburn/auburn-10.jpg'),
  11: require('../assets/courses/auburn/auburn-11.jpg'),
  12: require('../assets/courses/auburn/auburn-12.jpg'),
  13: require('../assets/courses/auburn/auburn-13.jpg'),
  14: require('../assets/courses/auburn/auburn-14.jpg'),
  15: require('../assets/courses/auburn/auburn-15.jpg'),
  16: require('../assets/courses/auburn/auburn-16.jpg'),
  17: require('../assets/courses/auburn/auburn-17.jpg'),
  18: require('../assets/courses/auburn/auburn-18.jpg'),
};

export function auburnRender(hole: number): ImageSourcePropType {
  return RENDERS[hole] ?? RENDERS[1]!;
}
