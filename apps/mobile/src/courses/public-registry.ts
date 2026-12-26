import { COURSE_REGISTRY as shipped, type RegistryCourse } from './generated/registry.shipped';

// Deny both the photo and its attribution, including saved tactical selections.
export const COURSE_REGISTRY: readonly RegistryCourse[] = shipped.map(course =>
  course.id !== 'high-cedars' ? course : {
    ...course,
    attribution: '',
    holes: course.holes.map(hole => ({ ...hole, images: {} })),
  });
